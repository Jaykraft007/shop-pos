import { Router } from 'express';
import { z } from 'zod';
import { Role, MovementType, SaleStatus, PaymentMethod, Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { writeAudit } from '../utils/audit';

const router = Router();
router.use(authenticate);

const checkoutSchema = z.object({
  items: z.array(z.object({
    partId: z.string().min(1),
    quantity: z.number().int().positive(),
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

  try {
    const sale = await prisma.$transaction(async (tx) => {
      let resolvedCustomerId = customerId;
      let resolvedCustomerName: string | null = null;

      if (!resolvedCustomerId && customerName) {
        const customer = await tx.customer.create({ data: { name: customerName, phone: customerPhone } });
        resolvedCustomerId = customer.id;
        resolvedCustomerName = customer.name;
      } else if (resolvedCustomerId) {
        const customer = await tx.customer.findUnique({ where: { id: resolvedCustomerId } });
        if (!customer) throw new Error('That customer no longer exists');
        resolvedCustomerName = customer.name;
      }

      let subtotal = new Prisma.Decimal(0);
      const lineData: { partId: string; quantity: number; unitPrice: Prisma.Decimal; lineTotal: Prisma.Decimal }[] = [];

      for (const item of items) {
        const part = await tx.part.findUnique({ where: { id: item.partId } });
        if (!part || !part.active) throw new Error(`Part not found: ${item.partId}`);
        if (part.quantity < item.quantity) throw new Error(`Insufficient stock for ${part.name} (available: ${part.quantity})`);

        const lineTotal = part.sellPrice.mul(item.quantity);
        subtotal = subtotal.add(lineTotal);
        lineData.push({ partId: part.id, quantity: item.quantity, unitPrice: part.sellPrice, lineTotal });

        await tx.part.update({ where: { id: part.id }, data: { quantity: { decrement: item.quantity } } });
        await tx.stockMovement.create({
          data: { partId: part.id, type: MovementType.SALE, quantityChange: -item.quantity, userId: req.user!.id, userName: req.user!.name, note: 'Sale checkout' },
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
          items: { create: lineData },
        },
        include: { items: { include: { part: { select: { name: true, sku: true } } } }, customer: true, cashier: { select: { name: true } } },
      });

      return created;
    });

    await writeAudit({ user: req.user!, action: 'SALE_CREATE', entityType: 'Sale', entityId: sale.id, after: sale });
    res.status(201).json(sale);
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
        items: { include: { part: { select: { name: true, sku: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.sale.count({ where }),
  ]);

  res.json({ sales, total, page: Number(page), pageSize: take });
});

// GET my own recent sales (sales role — for receipt reprint on their own shift)
router.get('/mine', async (req, res) => {
  const sales = await prisma.sale.findMany({
    where: { cashierId: req.user!.id, createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } },
    include: { items: { include: { part: { select: { name: true } } } }, customer: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json(sales);
});

router.get('/:id', async (req, res) => {
  const sale = await prisma.sale.findUnique({
    where: { id: req.params.id },
    include: { items: { include: { part: { select: { name: true, sku: true } } } }, customer: true, cashier: { select: { name: true } } },
  });
  if (!sale) return res.status(404).json({ error: 'Sale not found' });
  if (req.user!.role !== Role.ADMIN && sale.cashierId !== req.user!.id) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  res.json(sale);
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
    await tx.sale.update({ where: { id: sale.id }, data: { status: SaleStatus.VOID } });
  });

  await writeAudit({ user: req.user!, action: 'SALE_VOID', entityType: 'Sale', entityId: sale.id, before: { status: sale.status }, after: { status: SaleStatus.VOID } });
  res.json({ ok: true });
});

export default router;
