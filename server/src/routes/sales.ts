import { Router } from 'express';
import { z } from 'zod';
import { Role, MovementType, SaleStatus, PaymentMethod, Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { writeAudit } from '../utils/audit';
import { formatQty, isStepMultiple, moneyRound, qtyIn, qtyOut } from '../utils/quantity';
import { askingPrice, checkAgreedPrice, priceFloor } from '../utils/negotiation';
import { isFabricEnabled } from '../modules/fabric/guard';
import { consumeFromBundles, restoreCutsForSaleItems, type PlannedCut } from '../modules/fabric/service';

const router = Router();
router.use(authenticate);

/** Quantities go out as numbers, money as exact strings — see utils/quantity. */
function serializeSale(sale: any) {
  return {
    ...sale,
    items: sale.items?.map((item: any) => ({ ...item, quantity: qtyOut(item.quantity) })),
  };
}

const checkoutSchema = z.object({
  items: z.array(z.object({
    partId: z.string().min(1),
    // Decimal: 1.5 yards of cloth is one line, not two.
    quantity: z.number().positive(),
    // The price haggled down to. Absent means the customer paid the asking
    // price, so an ordinary sale sends exactly what it always did.
    agreedPrice: z.number().nonnegative().optional(),
  })).min(1),
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  customerPhone: z.string().optional(),
  discount: z.number().nonnegative().default(0),
  // Both optional, so a plain cash sale sends exactly what it always did.
  paymentMethod: z.nativeEnum(PaymentMethod).default(PaymentMethod.CASH),
  amountPaid: z.number().nonnegative().optional(),
});

// POST /api/sales — checkout (sales + admin)
router.post('/', async (req, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { items, customerId, customerName, customerPhone, discount, paymentMethod, amountPaid } = parsed.data;

  // Nobody can owe money anonymously — a debt with no name on it is
  // unrecoverable. Cash sales are untouched by this and never need a customer.
  if (paymentMethod === PaymentMethod.CREDIT && !customerId && !customerName) {
    return res.status(400).json({ error: 'A credit sale must be attached to a customer.' });
  }

  // Two lines of the same product are one line — otherwise a fabric could be
  // cut twice off different bundles for what the customer sees as one length.
  // One agreed price per product: the till only ever sends one line each, and
  // a product cannot be two prices on the same receipt.
  const merged = new Map<string, { quantity: number; agreedPrice?: number }>();
  for (const item of items) {
    const existing = merged.get(item.partId);
    merged.set(item.partId, {
      quantity: (existing?.quantity ?? 0) + item.quantity,
      agreedPrice: item.agreedPrice ?? existing?.agreedPrice,
    });
  }
  const mergedItems = [...merged].map(([partId, rest]) => ({ partId, ...rest }));

  const fabricOn = await isFabricEnabled();
  const settings = await prisma.shopSettings.findUnique({
    where: { id: 1 },
    select: { negotiationEnabled: true, maxNegotiationPercent: true },
  });

  try {
    const sale = await prisma.$transaction(async (tx) => {
      let resolvedCustomerId = customerId;
      let resolvedCustomerName: string | null = null;
      // Read from the customer record, never from the request: otherwise the
      // till could simply claim trade prices for anybody.
      let isTailor = false;

      if (!resolvedCustomerId && customerName) {
        const customer = await tx.customer.create({ data: { name: customerName, phone: customerPhone } });
        resolvedCustomerId = customer.id;
        resolvedCustomerName = customer.name;
      } else if (resolvedCustomerId) {
        const customer = await tx.customer.findUnique({ where: { id: resolvedCustomerId } });
        if (!customer) throw new Error('That customer no longer exists');
        resolvedCustomerName = customer.name;
        isTailor = customer.isTailor;
      }

      let subtotal = new Prisma.Decimal(0);
      let negotiatedOff = new Prisma.Decimal(0);
      const lineData: {
        partId: string;
        quantity: Prisma.Decimal;
        listPrice: Prisma.Decimal;
        unitPrice: Prisma.Decimal;
        lineTotal: Prisma.Decimal;
      }[] = [];
      // Which bundles each fabric line was cut from, kept until the sale rows
      // exist and the cuts can be pinned to a sale item.
      const cutPlans = new Map<string, PlannedCut[]>();

      for (const item of mergedItems) {
        const part = await tx.part.findUnique({ where: { id: item.partId }, include: { fabric: true } });
        if (!part || !part.active) throw new Error(`Part not found: ${item.partId}`);

        if (part.fabric && !fabricOn) {
          throw new Error(`${part.name} is a fabric, and fabric selling is currently turned off.`);
        }

        const quantity = qtyIn(item.quantity);
        if (!isStepMultiple(quantity, part.saleStep)) {
          throw new Error(`${part.name} is sold in steps of ${formatQty(part.saleStep)} ${part.unit}.`);
        }
        if (part.quantity.lessThan(quantity)) {
          throw new Error(`Insufficient stock for ${part.name} (available: ${formatQty(part.quantity)} ${part.unit})`);
        }

        // The asking price is snapshotted whether or not anyone haggled, so a
        // sale always records what was being asked as well as what was paid.
        // For a tailor that is their trade price, which is what they are
        // genuinely being asked — not the retail price minus something.
        const listPrice = askingPrice(part.sellPrice, part.tailorPrice, isTailor);
        let unitPrice = listPrice;

        if (item.agreedPrice !== undefined) {
          if (!settings?.negotiationEnabled) {
            throw new Error('Agreeing a different price is turned off for this shop.');
          }
          const agreed = new Prisma.Decimal(item.agreedPrice).toDecimalPlaces(2);
          const limit = priceFloor(
            req.user!.role,
            listPrice,
            part.costPrice,
            settings.maxNegotiationPercent,
          );
          const problem = checkAgreedPrice(agreed, listPrice, limit, part.name);
          if (problem) throw new Error(problem);
          unitPrice = agreed;
        }

        // Rounded per line, so the receipt's lines always add up to its total.
        const lineTotal = moneyRound(unitPrice.mul(quantity));
        subtotal = subtotal.add(lineTotal);
        negotiatedOff = negotiatedOff.add(moneyRound(listPrice.sub(unitPrice).mul(quantity)));
        lineData.push({ partId: part.id, quantity, listPrice, unitPrice, lineTotal });

        // Cloth also comes off specific bundles. That takes exactly the same
        // amount off the bundles as the line below takes off the product, so
        // "quantity equals the sum of what is left on the bundles" holds.
        if (part.fabric) {
          cutPlans.set(part.id, await consumeFromBundles(tx, part.id, quantity, part.name));
        }

        await tx.part.update({ where: { id: part.id }, data: { quantity: { decrement: quantity } } });
        await tx.stockMovement.create({
          data: { partId: part.id, type: MovementType.SALE, quantityChange: quantity.negated(), userId: req.user!.id, userName: req.user!.name, note: 'Sale checkout' },
        });
      }

      const total = subtotal.sub(discount);
      if (total.isNegative()) throw new Error('Discount cannot exceed subtotal');

      // A cash sale is settled in full by definition — the two can never
      // disagree. On credit, whatever was handed over now (possibly nothing)
      // is the deposit, and the rest becomes the customer's balance.
      let paid: Prisma.Decimal;
      if (paymentMethod === PaymentMethod.CASH) {
        paid = total;
      } else {
        paid = new Prisma.Decimal(amountPaid ?? 0);
        if (paid.greaterThan(total)) throw new Error('The amount paid cannot be more than the total');
      }

      const created = await tx.sale.create({
        data: {
          customerId: resolvedCustomerId,
          customerName: resolvedCustomerName,
          cashierId: req.user!.id,
          cashierName: req.user!.name,
          subtotal,
          discount,
          total,
          paymentMethod,
          amountPaid: paid,
          status: SaleStatus.COMPLETED,
          negotiatedOff,
          pricedAsTailor: isTailor,
          items: { create: lineData },
        },
        include: { items: { include: { part: { select: { name: true, sku: true, unit: true } } } }, customer: true, cashier: { select: { name: true } } },
      });

      // Now the sale items exist, pin each cut to the line it was cut for.
      // This is what lets a void put the right cloth back on the right bundle.
      for (const item of created.items) {
        const cuts = cutPlans.get(item.partId);
        if (!cuts?.length) continue;
        await tx.fabricCut.createMany({
          data: cuts.map((cut) => ({ saleItemId: item.id, bundleId: cut.bundleId, quantity: cut.quantity })),
        });
      }

      return created;
    });

    const serialized = serializeSale(sale);
    await writeAudit({ user: req.user!, action: 'SALE_CREATE', entityType: 'Sale', entityId: sale.id, after: serialized });
    res.status(201).json(serialized);
  } catch (err: any) {
    res.status(400).json({ error: err.message ?? 'Checkout failed' });
  }
});

// GET /api/sales — admin transaction browser (filters: from, to, cashierId, status, customerId)
router.get('/', requireRole(Role.ADMIN), async (req, res) => {
  const { from, to, cashierId, status, customerId, page = '1', pageSize = '50' } = req.query as Record<string, string>;
  const where: any = {};
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }
  if (cashierId) where.cashierId = cashierId;
  if (status) where.status = status;
  if (customerId) where.customerId = customerId;

  const take = Math.min(parseInt(pageSize, 10) || 50, 200);
  const skip = (Math.max(parseInt(page, 10) || 1, 1) - 1) * take;

  const [sales, total] = await prisma.$transaction([
    prisma.sale.findMany({
      where,
      include: {
        cashier: { select: { name: true } },
        customer: { select: { name: true } },
        items: { include: { part: { select: { name: true, sku: true, unit: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.sale.count({ where }),
  ]);

  res.json({ sales: sales.map(serializeSale), total, page: Number(page), pageSize: take });
});

/**
 * GET /api/sales/negotiations — who is giving away how much.
 *
 * The detective half of letting staff agree prices. A single generous sale is
 * ordinary; the same cashier giving away far more than everyone else, week
 * after week, is the pattern worth looking at, and it only shows up when the
 * figures sit side by side.
 */
router.get('/negotiations', requireRole(Role.ADMIN), async (req, res) => {
  const { from, to } = req.query as Record<string, string | undefined>;
  const where: any = { status: SaleStatus.COMPLETED };
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }

  const byCashier = await prisma.sale.groupBy({
    by: ['cashierName'],
    where,
    _sum: { negotiatedOff: true, subtotal: true, discount: true },
    _count: { _all: true },
  });

  const rows = byCashier
    .map((row) => {
      const given = row._sum.negotiatedOff ?? new Prisma.Decimal(0);
      const sold = row._sum.subtotal ?? new Prisma.Decimal(0);
      // Measured against what they would have taken at the asking price, so a
      // busy cashier isn't flagged simply for selling more than everyone else.
      const asked = sold.add(given);
      return {
        cashierName: row.cashierName,
        saleCount: row._count._all,
        sold: sold.toString(),
        negotiatedOff: given.toString(),
        discounted: (row._sum.discount ?? new Prisma.Decimal(0)).toString(),
        percentOfAsking: asked.greaterThan(0) ? given.div(asked).mul(100).toDecimalPlaces(1).toNumber() : 0,
      };
    })
    .sort((a, b) => Number(b.negotiatedOff) - Number(a.negotiatedOff));

  res.json({
    cashiers: rows,
    totalNegotiatedOff: rows.reduce((sum, r) => sum + Number(r.negotiatedOff), 0).toFixed(2),
  });
});

// GET my own recent sales (sales role — for receipt reprint on their own shift)
router.get('/mine', async (req, res) => {
  const sales = await prisma.sale.findMany({
    where: { cashierId: req.user!.id, createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } },
    include: { items: { include: { part: { select: { name: true, unit: true } } } }, customer: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json(sales.map(serializeSale));
});

router.get('/:id', async (req, res) => {
  const sale = await prisma.sale.findUnique({
    where: { id: req.params.id },
    include: { items: { include: { part: { select: { name: true, sku: true, unit: true } } } }, customer: true, cashier: { select: { name: true } } },
  });
  if (!sale) return res.status(404).json({ error: 'Sale not found' });
  if (req.user!.role !== Role.ADMIN && sale.cashierId !== req.user!.id) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  res.json(serializeSale(sale));
});

// POST /api/sales/:id/void — admin only, restocks items
router.post('/:id/void', requireRole(Role.ADMIN), async (req, res) => {
  const sale = await prisma.sale.findUnique({ where: { id: req.params.id as string }, include: { items: true } });
  if (!sale) return res.status(404).json({ error: 'Sale not found' });
  if (sale.status === SaleStatus.VOID) return res.status(400).json({ error: 'Sale already voided' });

  await prisma.$transaction(async (tx) => {
    for (const item of sale.items) {
      await tx.part.update({ where: { id: item.partId }, data: { quantity: { increment: item.quantity } } });
      await tx.stockMovement.create({
        data: { partId: item.partId, type: MovementType.SALE_VOID, quantityChange: item.quantity, userId: req.user!.id, userName: req.user!.name, note: `Void of sale #${sale.receiptNo}` },
      });
    }
    // Cloth goes back on the very bundles it was cut from, reopening any that
    // this sale had finished. No-op for a sale with no fabric on it.
    await restoreCutsForSaleItems(tx, sale.items.map((item) => item.id));
    await tx.sale.update({ where: { id: sale.id }, data: { status: SaleStatus.VOID } });
  });

  await writeAudit({ user: req.user!, action: 'SALE_VOID', entityType: 'Sale', entityId: sale.id, before: { status: sale.status }, after: { status: SaleStatus.VOID } });
  res.json({ ok: true });
});

export default router;
