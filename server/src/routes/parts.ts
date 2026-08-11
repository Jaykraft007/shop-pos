import { Router } from 'express';
import { z } from 'zod';
import { Role, MovementType } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { writeAudit } from '../utils/audit';

const router = Router();
router.use(authenticate);

const partSelectAdmin = {
  id: true, sku: true, name: true, description: true, categoryId: true,
  category: { select: { id: true, name: true } },
  costPrice: true, sellPrice: true, quantity: true, reorderLevel: true,
  unit: true, active: true, createdAt: true, updatedAt: true,
};

const partSelectSales = {
  id: true, sku: true, name: true, description: true, categoryId: true,
  category: { select: { id: true, name: true } },
  sellPrice: true, quantity: true, unit: true, active: true,
};

// GET /api/parts?search=&lowStock=true&categoryId=
router.get('/', async (req, res) => {
  const { search, lowStock, categoryId } = req.query as Record<string, string | undefined>;
  const where: any = { active: true };
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { sku: { contains: search, mode: 'insensitive' } },
    ];
  }
  if (categoryId) where.categoryId = categoryId;

  const isAdmin = req.user!.role === Role.ADMIN;
  let parts = await prisma.part.findMany({
    where,
    select: isAdmin ? partSelectAdmin : partSelectSales,
    orderBy: { name: 'asc' },
  });

  if (lowStock === 'true') {
    parts = parts.filter((p: any) => p.quantity <= p.reorderLevel);
  }
  res.json(parts);
});

router.get('/categories', async (_req, res) => {
  const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } });
  res.json(categories);
});

router.get('/:id', async (req, res) => {
  const isAdmin = req.user!.role === Role.ADMIN;
  const part = await prisma.part.findUnique({
    where: { id: req.params.id },
    select: isAdmin ? partSelectAdmin : partSelectSales,
  });
  if (!part) return res.status(404).json({ error: 'Part not found' });
  res.json(part);
});

router.get('/:id/movements', requireRole(Role.ADMIN), async (req, res) => {
  const movements = await prisma.stockMovement.findMany({
    where: { partId: req.params.id as string },
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(movements);
});

const createSchema = z.object({
  sku: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  categoryName: z.string().optional(),
  costPrice: z.number().nonnegative(),
  sellPrice: z.number().nonnegative(),
  quantity: z.number().int().nonnegative().default(0),
  reorderLevel: z.number().int().nonnegative().default(5),
  unit: z.string().default('pcs'),
});

router.post('/', requireRole(Role.ADMIN), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { categoryName, ...data } = parsed.data;

  const existingSku = await prisma.part.findUnique({ where: { sku: data.sku } });
  if (existingSku) return res.status(409).json({ error: 'SKU already exists' });

  let categoryId: string | undefined;
  if (categoryName) {
    const category = await prisma.category.upsert({
      where: { name: categoryName },
      update: {},
      create: { name: categoryName },
    });
    categoryId = category.id;
  }

  const part = await prisma.part.create({ data: { ...data, categoryId }, select: partSelectAdmin });

  if (part.quantity > 0) {
    await prisma.stockMovement.create({
      data: { partId: part.id, type: MovementType.RESTOCK, quantityChange: part.quantity, note: 'Initial stock', userId: req.user!.id, userName: req.user!.name },
    });
  }

  await writeAudit({ user: req.user!, action: 'PART_CREATE', entityType: 'Part', entityId: part.id, after: part });
  res.status(201).json(part);
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  categoryName: z.string().optional(),
  costPrice: z.number().nonnegative().optional(),
  sellPrice: z.number().nonnegative().optional(),
  reorderLevel: z.number().int().nonnegative().optional(),
  unit: z.string().optional(),
  active: z.boolean().optional(),
});

router.patch('/:id', requireRole(Role.ADMIN), async (req, res) => {
  const id = req.params.id as string;
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const before = await prisma.part.findUnique({ where: { id }, select: partSelectAdmin });
  if (!before) return res.status(404).json({ error: 'Part not found' });

  const { categoryName, ...data } = parsed.data;
  const updateData: any = { ...data };
  if (categoryName) {
    const category = await prisma.category.upsert({ where: { name: categoryName }, update: {}, create: { name: categoryName } });
    updateData.categoryId = category.id;
  }

  const part = await prisma.part.update({ where: { id }, data: updateData, select: partSelectAdmin });

  await writeAudit({ user: req.user!, action: 'PART_UPDATE', entityType: 'Part', entityId: part.id, before, after: part });
  res.json(part);
});

const stockSchema = z.object({
  type: z.nativeEnum(MovementType),
  quantityChange: z.number().int().refine((n) => n !== 0, 'Quantity change cannot be zero'),
  note: z.string().optional(),
});

router.post('/:id/stock', requireRole(Role.ADMIN), async (req, res) => {
  const parsed = stockSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { type, quantityChange, note } = parsed.data;

  const part = await prisma.part.findUnique({ where: { id: req.params.id as string } });
  if (!part) return res.status(404).json({ error: 'Part not found' });

  const newQuantity = part.quantity + quantityChange;
  if (newQuantity < 0) return res.status(400).json({ error: 'Resulting quantity cannot be negative' });

  const [updated] = await prisma.$transaction([
    prisma.part.update({ where: { id: part.id }, data: { quantity: newQuantity }, select: partSelectAdmin }),
    prisma.stockMovement.create({ data: { partId: part.id, type, quantityChange, note, userId: req.user!.id, userName: req.user!.name } }),
  ]);

  await writeAudit({
    user: req.user!,
    action: 'STOCK_ADJUST',
    entityType: 'Part',
    entityId: part.id,
    before: { quantity: part.quantity },
    after: { quantity: newQuantity, type, quantityChange, note },
  });
  res.json(updated);
});

router.delete('/:id', requireRole(Role.ADMIN), async (req, res) => {
  const id = req.params.id as string;
  const before = await prisma.part.findUnique({ where: { id } });
  if (!before) return res.status(404).json({ error: 'Part not found' });

  const part = await prisma.part.update({ where: { id }, data: { active: false }, select: partSelectAdmin });
  await writeAudit({ user: req.user!, action: 'PART_DEACTIVATE', entityType: 'Part', entityId: part.id, before: { active: before.active }, after: { active: false } });
  res.json(part);
});

export default router;
