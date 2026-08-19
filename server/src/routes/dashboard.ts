import { Router } from 'express';
import { Role, SaleStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireRole(Role.ADMIN));

router.get('/summary', async (_req, res) => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [todaySales, todayCount, lowStockParts, totalActiveParts, inventoryValue, credit] = await Promise.all([
    prisma.sale.aggregate({
      _sum: { total: true },
      where: { status: SaleStatus.COMPLETED, createdAt: { gte: startOfDay } },
    }),
    prisma.sale.count({ where: { status: SaleStatus.COMPLETED, createdAt: { gte: startOfDay } } }),
    // quantity is cast because Postgres hands numeric columns back as strings.
    // Without the cast the browser would be doing arithmetic on "28".
    prisma.$queryRaw<{ id: string; name: string; sku: string; quantity: number; reorderLevel: number; unit: string }[]>`
      SELECT id, name, sku, quantity::float8 AS quantity, "reorderLevel", unit
        FROM parts
       WHERE active = true AND quantity <= "reorderLevel"
       ORDER BY quantity ASC
       LIMIT 20
    `,
    prisma.part.count({ where: { active: true } }),
    prisma.$queryRaw<{ value: string }[]>`
      SELECT COALESCE(SUM(quantity * "costPrice"), 0)::text AS value FROM parts WHERE active = true
    `,
    // Money out on credit. Balances are summed per customer and only the
    // positive ones counted, so somebody carrying a credit note can't mask
    // what another customer still owes.
    prisma.$queryRaw<{ value: string; count: number }[]>`
      SELECT COALESCE(SUM(GREATEST(balance, 0)), 0)::text        AS value,
             COUNT(*) FILTER (WHERE balance > 0)::int            AS count
        FROM (
          SELECT COALESCE((
                   SELECT SUM(s.total - s."amountPaid") FROM sales s
                    WHERE s."customerId" = c.id AND s.status = 'COMPLETED'
                 ), 0)
               - COALESCE((
                   SELECT SUM(p.amount) FROM customer_payments p WHERE p."customerId" = c.id
                 ), 0) AS balance
            FROM customers c
        ) balances
    `,
  ]);

  res.json({
    todaySalesTotal: todaySales._sum.total ?? 0,
    todaySalesCount: todayCount,
    lowStockParts,
    totalActiveParts,
    inventoryCostValue: inventoryValue[0]?.value ?? '0',
    customerCreditOwed: credit[0]?.value ?? '0',
    customersOwingCount: credit[0]?.count ?? 0,
  });
});

export default router;
