import { Router } from 'express';
import { z } from 'zod';
import { Prisma, Role, SaleStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { writeAudit } from '../utils/audit';

const router = Router();
router.use(authenticate);

/**
 * What a customer owes is never stored — it is derived, every time, from the
 * sales and payments themselves:
 *
 *   owed = Σ (total − amountPaid) over COMPLETED sales  −  Σ payments
 *
 * A cash sale has amountPaid == total, so it adds nothing. Voiding a credit
 * sale drops it out of the sum, so the debt reverses on its own. Nothing can
 * fall out of step with the records it came from.
 */
async function customerTotals(customerId: string) {
  const [saleAgg, paymentAgg] = await Promise.all([
    prisma.sale.aggregate({
      where: { customerId, status: SaleStatus.COMPLETED },
      _sum: { total: true, amountPaid: true },
      _count: true,
    }),
    prisma.customerPayment.aggregate({ where: { customerId }, _sum: { amount: true } }),
  ]);

  const totalBought = saleAgg._sum.total ?? new Prisma.Decimal(0);
  const paidAtTill = saleAgg._sum.amountPaid ?? new Prisma.Decimal(0);
  const paidLater = paymentAgg._sum.amount ?? new Prisma.Decimal(0);

  return {
    totalBought,
    saleCount: saleAgg._count,
    owed: totalBought.sub(paidAtTill).sub(paidLater),
  };
}

// GET /api/customers — the account list. One aggregate query rather than a
// balance lookup per row, so this stays fast as the customer book grows.
router.get('/', async (req, res) => {
  const { search } = req.query as Record<string, string | undefined>;

  const filter = search
    ? Prisma.sql`WHERE c.name ILIKE ${`%${search}%`} OR c.phone ILIKE ${`%${search}%`}`
    : Prisma.empty;

  const rows = await prisma.$queryRaw<
    {
      id: string;
      name: string;
      phone: string | null;
      isTailor: boolean;
      createdAt: Date;
      totalBought: string;
      owed: string;
      saleCount: number;
    }[]
  >`
    SELECT c.id,
           c.name,
           c.phone,
           c."isTailor",
           c."createdAt",
           COALESCE(s.total_bought, 0)::text                          AS "totalBought",
           (COALESCE(s.unpaid, 0) - COALESCE(p.paid, 0))::text        AS owed,
           COALESCE(s.sale_count, 0)::int                             AS "saleCount"
      FROM customers c
      LEFT JOIN (
        SELECT "customerId",
               SUM(total)                 AS total_bought,
               SUM(total - "amountPaid")  AS unpaid,
               COUNT(*)                   AS sale_count
          FROM sales
         WHERE status = 'COMPLETED' AND "customerId" IS NOT NULL
         GROUP BY "customerId"
      ) s ON s."customerId" = c.id
      LEFT JOIN (
        SELECT "customerId", SUM(amount) AS paid
          FROM customer_payments
         GROUP BY "customerId"
      ) p ON p."customerId" = c.id
      ${filter}
     ORDER BY c.name ASC
     LIMIT 200
  `;

  res.json(rows);
});

// GET /api/customers/:id — the full account: totals, what they bought, and
// every payment they have made against it.
router.get('/:id', async (req, res) => {
  const customer = await prisma.customer.findUnique({ where: { id: req.params.id } });
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const [totals, sales, payments] = await Promise.all([
    customerTotals(customer.id),
    prisma.sale.findMany({
      where: { customerId: customer.id },
      include: { items: { include: { part: { select: { name: true, sku: true } } } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.customerPayment.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: 'desc' } }),
  ]);

  // Spread what they have paid across their unpaid sales oldest-first, purely
  // so the account page can mark each one settled or still outstanding. This
  // allocation is for display only — nothing about it is stored.
  let pool = payments.reduce((sum, p) => sum.add(p.amount), new Prisma.Decimal(0));
  const withRemaining = sales.map((sale) => {
    if (sale.status !== SaleStatus.COMPLETED) return { ...sale, remaining: '0' };
    const outstanding = sale.total.sub(sale.amountPaid);
    const applied = Prisma.Decimal.min(pool, outstanding);
    pool = pool.sub(applied);
    return { ...sale, remaining: outstanding.sub(applied).toFixed(2) };
  });

  res.json({
    ...customer,
    totalBought: totals.totalBought.toFixed(2),
    owed: totals.owed.toFixed(2),
    saleCount: totals.saleCount,
    // Money left over after clearing every debt — happens if a credit sale is
    // voided after it was paid for. Shown to the owner as credit in hand.
    creditInHand: pool.toFixed(2),
    sales: withRemaining.reverse(),
    payments,
  });
});

const customerSchema = z.object({
  name: z.string().min(1, 'A name is required'),
  phone: z.string().optional(),
  note: z.string().optional(),
  /**
   * Open to anyone at the till: a tailor who turns up while the owner is out
   * should not be turned away. It grants a standing discount, so it is
   * recorded under its own audit action rather than buried in a field diff —
   * every one ever granted is then one glance in Activity.
   */
  isTailor: z.boolean().optional(),
});

router.post('/', async (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const customer = await prisma.customer.create({
    data: {
      name: parsed.data.name,
      phone: parsed.data.phone || null,
      note: parsed.data.note || null,
      isTailor: parsed.data.isTailor ?? false,
    },
  });

  if (customer.isTailor) {
    await writeAudit({
      user: req.user!,
      action: 'CUSTOMER_TAILOR_SET',
      entityType: 'Customer',
      entityId: customer.id,
      after: { customer: customer.name, isTailor: true },
    });
  }
  await writeAudit({ user: req.user!, action: 'CUSTOMER_CREATE', entityType: 'Customer', entityId: customer.id, after: customer });
  res.status(201).json(customer);
});

/**
 * PATCH /api/customers/:id/tailor — mark an existing customer as a tailor.
 *
 * Its own route rather than opening up the edit one, which stays admin-only:
 * a cashier can grant the trade price without also being able to rename a
 * customer or rewrite their notes.
 */
router.patch('/:id/tailor', async (req, res) => {
  const parsed = z.object({ isTailor: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const before = await prisma.customer.findUnique({ where: { id: req.params.id as string } });
  if (!before) return res.status(404).json({ error: 'Customer not found' });
  if (before.isTailor === parsed.data.isTailor) return res.json(before);

  const customer = await prisma.customer.update({
    where: { id: before.id },
    data: { isTailor: parsed.data.isTailor },
  });

  await writeAudit({
    user: req.user!,
    action: 'CUSTOMER_TAILOR_SET',
    entityType: 'Customer',
    entityId: customer.id,
    before: { customer: before.name, isTailor: before.isTailor },
    after: { customer: customer.name, isTailor: customer.isTailor },
  });
  res.json(customer);
});

router.patch('/:id', requireRole(Role.ADMIN), async (req, res) => {
  const id = req.params.id as string;
  const parsed = customerSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const before = await prisma.customer.findUnique({ where: { id } });
  if (!before) return res.status(404).json({ error: 'Customer not found' });

  const customer = await prisma.customer.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone || null } : {}),
      ...(parsed.data.note !== undefined ? { note: parsed.data.note || null } : {}),
      // This route is already admin-only, so no second check is needed here.
      ...(parsed.data.isTailor !== undefined ? { isTailor: parsed.data.isTailor } : {}),
    },
  });

  await writeAudit({ user: req.user!, action: 'CUSTOMER_UPDATE', entityType: 'Customer', entityId: customer.id, before, after: customer });
  res.json(customer);
});

router.delete('/:id', requireRole(Role.ADMIN), async (req, res) => {
  const id = req.params.id as string;
  const customer = await prisma.customer.findUnique({ where: { id } });
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  // Deleting someone mid-debt would quietly wipe money owed to the shop.
  const { owed } = await customerTotals(customer.id);
  if (owed.greaterThan(0)) {
    return res.status(400).json({
      error: `${customer.name} still owes ₦${owed.toFixed(2)}. Settle the balance before deleting this customer.`,
    });
  }

  await writeAudit({ user: req.user!, action: 'CUSTOMER_DELETE', entityType: 'Customer', entityId: customer.id, before: customer });
  // Past sales keep customerName, so their receipts still read correctly.
  await prisma.customer.delete({ where: { id: customer.id } });
  res.json({ ok: true });
});

/* ------------------------------------------------------------- Settlement */

const paymentSchema = z.object({
  amount: z.number().positive('Enter an amount greater than zero'),
  method: z.enum(['CASH', 'TRANSFER', 'OTHER']).default('CASH'),
  note: z.string().optional(),
});

// POST /api/customers/:id/payments — a customer paying down what they owe.
// Open to sales staff as well as the owner, so anyone at the till can take
// the money; every entry records who received it.
router.post('/:id/payments', async (req, res) => {
  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const customer = await prisma.customer.findUnique({ where: { id: req.params.id } });
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const { owed } = await customerTotals(customer.id);
  if (owed.lessThanOrEqualTo(0)) {
    return res.status(400).json({ error: `${customer.name} does not owe anything right now.` });
  }

  const amount = new Prisma.Decimal(parsed.data.amount);
  if (amount.greaterThan(owed)) {
    return res.status(400).json({
      error: `That is more than ${customer.name} owes. The balance is ₦${owed.toFixed(2)}.`,
    });
  }

  const payment = await prisma.customerPayment.create({
    data: {
      customerId: customer.id,
      amount,
      method: parsed.data.method,
      note: parsed.data.note || null,
      receivedById: req.user!.id,
      receivedByName: req.user!.name,
    },
  });

  const after = await customerTotals(customer.id);

  await writeAudit({
    user: req.user!,
    action: 'CUSTOMER_PAYMENT',
    entityType: 'Customer',
    entityId: customer.id,
    before: { owed: owed.toFixed(2) },
    after: { paid: amount.toFixed(2), method: payment.method, owed: after.owed.toFixed(2), customer: customer.name },
  });

  res.status(201).json({ payment, owed: after.owed.toFixed(2), settled: after.owed.lessThanOrEqualTo(0) });
});

export default router;
