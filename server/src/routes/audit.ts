import { Router } from 'express';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireRole(Role.ADMIN));

// GET /api/audit?entityType=&userId=&from=&to=&page=&pageSize=
router.get('/', async (req, res) => {
  const { entityType, userId, action, from, to, page = '1', pageSize = '50' } = req.query as Record<string, string>;
  const where: any = {};
  if (entityType) where.entityType = entityType;
  if (userId) where.userId = userId;
  if (action) where.action = action;
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }

  const take = Math.min(parseInt(pageSize, 10) || 50, 200);
  const skip = (Math.max(parseInt(page, 10) || 1, 1) - 1) * take;

  const [logs, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      include: { user: { select: { name: true, username: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.auditLog.count({ where }),
  ]);

  res.json({ logs, total, page: Number(page), pageSize: take });
});

export default router;
