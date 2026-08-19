import { Router } from 'express';
import { z } from 'zod';
import { Role, MovementType, Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { writeAudit } from '../utils/audit';
import { qtyIn, qtyOut } from '../utils/quantity';
import { askingPrice, priceFloor } from '../utils/negotiation';
import { isFabricEnabled } from '../modules/fabric/guard';
import { serializeFabricDetail } from '../modules/fabric/service';

const router = Router();
router.use(authenticate);

const partSelectAdmin = {
  id: true, sku: true, name: true, description: true, categoryId: true,
  category: { select: { id: true, name: true } },
  costPrice: true, sellPrice: true, tailorPrice: true, quantity: true, reorderLevel: true,
  unit: true, saleStep: true, active: true, createdAt: true, updatedAt: true,
};

// costPrice is selected but never sent to a cashier — see serializePart. It
// is here because the lowest price they may agree to is derived from it.
const partSelectSales = {
  id: true, sku: true, name: true, description: true, categoryId: true,
  category: { select: { id: true, name: true } },
  costPrice: true,
  sellPrice: true, tailorPrice: true, quantity: true, unit: true, saleStep: true, active: true,
};

interface SerializeOptions {
  isAdmin: boolean;
  /** Absent when haggling is switched off, and no floor is sent at all. */
  maxNegotiationPercent?: Prisma.Decimal;
}

/** The routes below are all behind requireRole(ADMIN), and none of them is a
    till, so they neither hide the cost price nor need a negotiation floor. */
const ADMIN_VIEW: SerializeOptions = { isAdmin: true };

/**
 * Quantities leave as plain numbers while money keeps its exact string form —
 * see utils/quantity for why. Doing it here means every screen that already
 * treats `quantity` as a number carries on working untouched.
 */
function serializePart(part: any, options: SerializeOptions) {
  const out: any = { ...part, quantity: qtyOut(part.quantity) };
  if (part.saleStep !== undefined) out.saleStep = qtyOut(part.saleStep);
  if ('fabric' in part) out.fabric = serializeFabricDetail(part.fabric);

  if (options.maxNegotiationPercent) {
    const role = options.isAdmin ? Role.ADMIN : Role.SALES;
    const floorFor = (asking: Prisma.Decimal) =>
      priceFloor(role, asking, part.costPrice, options.maxNegotiationPercent!).floor.toString();

    out.minPrice = floorFor(part.sellPrice);
    // A tailor haggles down from their own price, so their floor is measured
    // from it too — sent alongside, so the till never has to guess.
    if (part.tailorPrice) {
      out.tailorMinPrice = floorFor(askingPrice(part.sellPrice, part.tailorPrice, true));
    }
  }

  // The cashier's own view has never shown what stock costs, and the floor
  // above must not become a back door to it.
  if (!options.isAdmin) delete out.costPrice;
  return out;
}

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
  // Cloth is only sellable while the module is on. Switching it off hides
  // those products from the till without deleting a thing, so switching it
  // back on restores the shop exactly as it was.
  const fabricOn = await isFabricEnabled();
  if (!fabricOn) where.fabric = { is: null };

  const settings = await prisma.shopSettings.findUnique({
    where: { id: 1 },
    select: { negotiationEnabled: true, maxNegotiationPercent: true },
  });
  const options = {
    isAdmin,
    maxNegotiationPercent: settings?.negotiationEnabled ? settings.maxNegotiationPercent : undefined,
  };

  let parts = await prisma.part.findMany({
    where,
    select: {
      ...(isAdmin ? partSelectAdmin : partSelectSales),
      // The design comes along so the till can group a cloth's colours onto
      // one tile without a second request.
      ...(fabricOn ? { fabric: { include: { design: { select: { id: true, name: true } } } } } : {}),
    },
    orderBy: { name: 'asc' },
  });

  if (lowStock === 'true') {
    parts = parts.filter((p: any) => qtyOut(p.quantity) <= p.reorderLevel);
  }
  res.json(parts.map((p) => serializePart(p, options)));
});

router.get('/categories', async (_req, res) => {
  const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } });
  res.json(categories);
});

router.get('/:id', async (req, res) => {
  const isAdmin = req.user!.role === Role.ADMIN;
  const fabricOn = await isFabricEnabled();
  const part = await prisma.part.findUnique({
    where: { id: req.params.id },
    select: { ...(isAdmin ? partSelectAdmin : partSelectSales), ...(fabricOn ? { fabric: true } : {}) },
  });
  if (!part) return res.status(404).json({ error: 'Part not found' });

  const settings = await prisma.shopSettings.findUnique({
    where: { id: 1 },
    select: { negotiationEnabled: true, maxNegotiationPercent: true },
  });
  res.json(
    serializePart(part, {
      isAdmin,
      maxNegotiationPercent: settings?.negotiationEnabled ? settings.maxNegotiationPercent : undefined,
    }),
  );
});

router.get('/:id/movements', requireRole(Role.ADMIN), async (req, res) => {
  const movements = await prisma.stockMovement.findMany({
    where: { partId: req.params.id as string },
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(movements.map((m) => ({ ...m, quantityChange: qtyOut(m.quantityChange) })));
});

const createSchema = z.object({
  sku: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  categoryName: z.string().optional(),
  costPrice: z.number().nonnegative(),
  sellPrice: z.number().nonnegative(),
  // Null clears it, which is how a shop stops giving a trade price.
  tailorPrice: z.number().nonnegative().nullable().optional(),
  // Decimal, so a fabric can open with 28.5 yards already on the shelf.
  quantity: z.number().nonnegative().default(0),
  reorderLevel: z.number().int().nonnegative().default(5),
  unit: z.string().default('pcs'),
});

router.post('/', requireRole(Role.ADMIN), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { categoryName, ...data } = parsed.data;

  const existingSku = await prisma.part.findUnique({ where: { sku: data.sku } });
  if (existingSku) return res.status(409).json({ error: 'SKU already exists' });

  // A trade price above the ordinary one is always a typo, and one that would
  // quietly overcharge the shop's best customers.
  if (data.tailorPrice != null && data.tailorPrice > data.sellPrice) {
    return res.status(400).json({ error: 'The tailor price cannot be more than the normal selling price.' });
  }

  let categoryId: string | undefined;
  if (categoryName) {
    const category = await prisma.category.upsert({
      where: { name: categoryName },
      update: {},
      create: { name: categoryName },
    });
    categoryId = category.id;
  }

  const part = await prisma.part.create({
    data: { ...data, quantity: qtyIn(data.quantity), categoryId },
    select: partSelectAdmin,
  });

  if (part.quantity.greaterThan(0)) {
    await prisma.stockMovement.create({
      data: { partId: part.id, type: MovementType.RESTOCK, quantityChange: part.quantity, note: 'Initial stock', userId: req.user!.id, userName: req.user!.name },
    });
  }

  const serialized = serializePart(part, ADMIN_VIEW);
  await writeAudit({ user: req.user!, action: 'PART_CREATE', entityType: 'Part', entityId: part.id, after: serialized });
  res.status(201).json(serialized);
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  categoryName: z.string().optional(),
  costPrice: z.number().nonnegative().optional(),
  sellPrice: z.number().nonnegative().optional(),
  tailorPrice: z.number().nonnegative().nullable().optional(),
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

  const effectiveSell = data.sellPrice ?? Number(before.sellPrice);
  const effectiveTailor = data.tailorPrice === undefined ? Number(before.tailorPrice ?? NaN) : data.tailorPrice;
  if (effectiveTailor != null && !Number.isNaN(effectiveTailor) && effectiveTailor > effectiveSell) {
    return res.status(400).json({ error: 'The tailor price cannot be more than the normal selling price.' });
  }

  const updateData: any = { ...data };
  if (categoryName) {
    const category = await prisma.category.upsert({ where: { name: categoryName }, update: {}, create: { name: categoryName } });
    updateData.categoryId = category.id;
  }

  const part = await prisma.part.update({ where: { id }, data: updateData, select: partSelectAdmin });

  const serialized = serializePart(part, ADMIN_VIEW);
  await writeAudit({
    user: req.user!,
    action: 'PART_UPDATE',
    entityType: 'Part',
    entityId: part.id,
    before: serializePart(before, ADMIN_VIEW),
    after: serialized,
  });
  res.json(serialized);
});

const stockSchema = z.object({
  type: z.nativeEnum(MovementType),
  quantityChange: z.number().refine((n) => n !== 0, 'Quantity change cannot be zero'),
  note: z.string().optional(),
});

router.post('/:id/stock', requireRole(Role.ADMIN), async (req, res) => {
  const parsed = stockSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { type, quantityChange, note } = parsed.data;

  const part = await prisma.part.findUnique({ where: { id: req.params.id as string }, include: { fabric: true } });
  if (!part) return res.status(404).json({ error: 'Part not found' });

  // A fabric's stock is the sum of what is left on its bundles. Editing the
  // total directly would put the two out of step, so cloth is corrected on
  // the bundle it actually belongs to instead.
  if (part.fabric) {
    return res.status(400).json({
      error: 'This is a fabric — receive or correct its stock on the Fabric page so the bundle count stays right.',
    });
  }

  const change = qtyIn(quantityChange);
  const newQuantity = part.quantity.add(change);
  if (newQuantity.isNegative()) return res.status(400).json({ error: 'Resulting quantity cannot be negative' });

  const [updated] = await prisma.$transaction([
    prisma.part.update({ where: { id: part.id }, data: { quantity: newQuantity }, select: partSelectAdmin }),
    prisma.stockMovement.create({ data: { partId: part.id, type, quantityChange: change, note, userId: req.user!.id, userName: req.user!.name } }),
  ]);

  await writeAudit({
    user: req.user!,
    action: 'STOCK_ADJUST',
    entityType: 'Part',
    entityId: part.id,
    before: { quantity: qtyOut(part.quantity) },
    after: { quantity: qtyOut(newQuantity), type, quantityChange, note },
  });
  res.json(serializePart(updated, ADMIN_VIEW));
});

router.delete('/:id', requireRole(Role.ADMIN), async (req, res) => {
  const id = req.params.id as string;
  const before = await prisma.part.findUnique({ where: { id } });
  if (!before) return res.status(404).json({ error: 'Part not found' });

  const part = await prisma.part.update({ where: { id }, data: { active: false }, select: partSelectAdmin });
  await writeAudit({ user: req.user!, action: 'PART_DEACTIVATE', entityType: 'Part', entityId: part.id, before: { active: before.active }, after: { active: false } });
  res.json(serializePart(part, ADMIN_VIEW));
});

export default router;
