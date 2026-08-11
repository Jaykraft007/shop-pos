import { Router } from 'express';
import { Role, SaleStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireRole(Role.ADMIN));

router.get('/summary', async (_req, res) => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [todaySales, todayCount, lowStockParts, totalActiveParts, inventoryValue] = await Promise.all([
    prisma.sale.aggregate({
      _sum: { total: true },
      where: { status: SaleStatus.COMPLETED, createdAt: { gte: startOfDay } },
    }),
    prisma.sale.count({ where: { status: SaleStatus.COMPLETED, createdAt: { gte: startOfDay } } }),
    prisma.$queryRaw<{ id: string; name: string; sku: string; quantity: number; reorderLevel: number }[]>`
      SELECT id, name, sku, quantity, "reorderLevel" FROM parts WHERE active = true AND quantity <= "reorderLevel" ORDER BY quantity ASC LIMIT 20
    `,
    prisma.part.count({ where: { active: true } }),
    prisma.$queryRaw<{ value: string }[]>`
      SELECT COALESCE(SUM(quantity * "costPrice"), 0)::text AS value FROM parts WHERE active = true
    `,
  ]);

  res.json({
    todaySalesTotal: todaySales._sum.total ?? 0,
    todaySalesCount: todayCount,
    lowStockParts,
    totalActiveParts,
    inventoryCostValue: inventoryValue[0]?.value ?? '0',
  });
});

export default router;
