import { Router } from 'express';
import { z } from 'zod';
import { FabricBundleStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../../prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { writeAudit } from '../../utils/audit';
import { formatQty, qtyIn, qtyOut } from '../../utils/quantity';
import { requireFabricModule } from './guard';
import {
  adjustBundle,
  colourPartName,
  createOpeningBundles,
  finishBundle,
  receiveBundles,
  serializeBundle,
  serializeDesign,
  summariseBundles,
} from './service';

const router = Router();
router.use(authenticate, requireFabricModule);

/* --------------------------------------------------------------- reading */

const designInclude = {
  colours: {
    include: { part: { include: { fabricBundles: true, category: { select: { id: true, name: true } } } } },
  },
} as const;

/** One design with each of its colours rolled up. */
function serializeDesignWithColours(design: any, isAdmin: boolean) {
  const colours = design.colours
    .filter((c: any) => c.part.active)
    .map((c: any) => ({
      partId: c.partId,
      sku: c.part.sku,
      name: c.part.name,
      colorName: c.colorName,
      colorHex: c.colorHex,
      sellPrice: c.part.sellPrice.toString(),
      costPrice: isAdmin ? c.part.costPrice.toString() : undefined,
      summary: summariseBundles(c.part.fabricBundles, design),
    }))
    .sort((a: any, b: any) => a.colorName.localeCompare(b.colorName));

  return {
    ...serializeDesign(design),
    colours,
    // The design's own headline: everything across its colours.
    onHand: colours.reduce((n: number, c: any) => n + c.summary.onHand, 0),
    colourCount: colours.length,
    needsAttentionCount: colours.filter(
      (c: any) => c.summary.lowOnBundles || c.summary.openBundleFinishing || c.summary.onHand <= 0,
    ).length,
  };
}

/** GET /api/fabric/stock — every cloth in the shop, grouped by design. */
router.get('/stock', async (req, res) => {
  const designs = await prisma.fabricDesign.findMany({
    include: designInclude,
    orderBy: { name: 'asc' },
  });
  const isAdmin = req.user!.role === Role.ADMIN;
  res.json(designs.map((d) => serializeDesignWithColours(d, isAdmin)));
});

/** GET /api/fabric/designs/:id — one cloth, for the edit form. */
router.get('/designs/:id', async (req, res) => {
  const design = await prisma.fabricDesign.findUnique({
    where: { id: req.params.id as string },
    include: designInclude,
  });
  if (!design) return res.status(404).json({ error: 'That fabric no longer exists' });
  res.json(serializeDesignWithColours(design, req.user!.role === Role.ADMIN));
});

/**
 * GET /api/fabric/colours — the colours this shop actually uses.
 *
 * The shop's own palette, built from what it has already stocked rather than
 * from a list somebody guessed at. Commonest first, so a seller's usual
 * colours are the ones under their thumb — and picking one reuses the exact
 * name and shade, which is what stops "Royal Blue" and "royal blue" both
 * existing.
 */
router.get('/colours', async (_req, res) => {
  const rows = await prisma.fabricDetail.groupBy({
    by: ['colorName', 'colorHex'],
    _count: { _all: true },
    orderBy: { _count: { colorName: 'desc' } },
    take: 40,
  });
  res.json(rows.map((r) => ({ name: r.colorName, hex: r.colorHex, uses: r._count._all })));
});

/** GET /api/fabric/parts/:partId/bundles — every bundle of one colour. */
router.get('/parts/:partId/bundles', async (req, res) => {
  const part = await prisma.part.findUnique({
    where: { id: req.params.partId as string },
    include: { fabric: { include: { design: true } }, fabricBundles: { orderBy: { code: 'desc' } } },
  });
  if (!part?.fabric) return res.status(404).json({ error: 'That product is not set up as a fabric' });

  res.json({
    part: {
      id: part.id,
      name: part.name,
      sku: part.sku,
      unit: part.unit,
      saleStep: qtyOut(part.saleStep),
      colorName: part.fabric.colorName,
      colorHex: part.fabric.colorHex,
    },
    design: serializeDesign(part.fabric.design),
    summary: summariseBundles(part.fabricBundles, part.fabric.design),
    bundles: part.fabricBundles.map(serializeBundle),
  });
});

/* ------------------------------------------------------- creating a cloth */

const colourSchema = z.object({
  colorName: z.string().min(1, 'Give the colour a name'),
  colorHex: z.string().min(1),
  /** Blank falls back to the design's price — most colours cost the same. */
  sellPrice: z.number().nonnegative().optional(),
  costPrice: z.number().nonnegative().optional(),
  // What is on the shelf today. Both default to nothing, because a new cloth
  // usually has none until the first delivery is recorded.
  openingFullBundles: z.number().int().nonnegative().default(0),
  openingPartUsed: z.number().nonnegative().default(0),
});

/** The cloth's shared setup, without its colours. Both creating and editing
    build on this, so the two can never drift apart. */
const designFields = z.object({
  name: z.string().min(1, 'Give the fabric a name'),
  unit: z.string().min(1).default('yards'),
  saleStep: z.number().positive().max(1),
  sellPrice: z.number().nonnegative(),
  // What a tailor pays for this cloth, in any colour. Null means the same as
  // everyone else.
  tailorPrice: z.number().nonnegative().nullable().optional(),
  costPrice: z.number().nonnegative().default(0),
  nominalPerBundle: z.number().positive(),
  expectedMin: z.number().positive(),
  expectedMax: z.number().positive(),
  lowBundleLevel: z.number().int().nonnegative().default(1),
  categoryName: z.string().optional(),
});

/** A bundle's expected range has to actually contain the usual amount, or
    "about to finish" would be measured against a number that can't happen. */
function checkBundleRange<T extends z.ZodTypeAny>(schema: T) {
  return schema
    .refine((d: any) => d.expectedMin <= d.expectedMax, {
      message: 'The fewest per bundle cannot be more than the most',
    })
    .refine((d: any) => d.expectedMin <= d.nominalPerBundle && d.nominalPerBundle <= d.expectedMax, {
      message: 'The usual amount per bundle has to sit inside the expected range',
    })
    .refine((d: any) => d.tailorPrice == null || d.tailorPrice <= d.sellPrice, {
      message: 'The tailor price cannot be more than the normal selling price',
    });
}

const designSchema = checkBundleRange(
  designFields.extend({ colours: z.array(colourSchema).min(1, 'Add at least one colour') }),
);

/** Turns "Ankara 402" + "Royal Blue" into a stable, readable SKU. */
function buildSku(designName: string, colorName: string, salt: number): string {
  const part = (text: string, len: number) =>
    text
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, len)
      .padEnd(len, 'X');
  return `${part(designName, 6)}-${part(colorName, 4)}-${String(salt).padStart(4, '0')}`;
}

async function uniqueSku(designName: string, colorName: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const sku = buildSku(designName, colorName, Math.floor(Math.random() * 10000));
    if (!(await prisma.part.findUnique({ where: { sku } }))) return sku;
  }
  throw new Error('Could not generate a unique SKU for that colour');
}

/**
 * POST /api/fabric/designs — add a cloth and all its colours in one go.
 *
 * Deliberately one call: a half-created fabric with colours but no bundles, or
 * products with no fabric settings, would be worse than no fabric at all.
 */
router.post('/designs', requireRole(Role.ADMIN), async (req, res) => {
  const parsed = designSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const input = parsed.data;

  const names = input.colours.map((c) => c.colorName.trim().toLowerCase());
  if (new Set(names).size !== names.length) {
    return res.status(400).json({ error: 'Two colours of the same cloth cannot share a name' });
  }

  try {
    // SKUs are checked outside the transaction to keep it short; the unique
    // index on parts.sku is what actually guarantees no collision.
    const skus = await Promise.all(input.colours.map((c) => uniqueSku(input.name, c.colorName)));

    const design = await prisma.$transaction(async (tx) => {
      let categoryId: string | undefined;
      if (input.categoryName) {
        const category = await tx.category.upsert({
          where: { name: input.categoryName },
          update: {},
          create: { name: input.categoryName },
        });
        categoryId = category.id;
      }

      const created = await tx.fabricDesign.create({
        data: {
          name: input.name,
          unit: input.unit,
          saleStep: qtyIn(input.saleStep),
          tailorPrice: input.tailorPrice == null ? null : new Prisma.Decimal(input.tailorPrice),
          nominalPerBundle: qtyIn(input.nominalPerBundle),
          expectedMin: qtyIn(input.expectedMin),
          expectedMax: qtyIn(input.expectedMax),
          lowBundleLevel: input.lowBundleLevel,
        },
      });

      for (const [index, colour] of input.colours.entries()) {
        const part = await tx.part.create({
          data: {
            sku: skus[index],
            name: colourPartName(input.name, colour.colorName),
            categoryId,
            costPrice: new Prisma.Decimal(colour.costPrice ?? input.costPrice),
            sellPrice: new Prisma.Decimal(colour.sellPrice ?? input.sellPrice),
            tailorPrice: input.tailorPrice == null ? null : new Prisma.Decimal(input.tailorPrice),
            quantity: 0,
            // One bundle's worth left is the point at which cloth needs
            // reordering, which keeps the ordinary low-stock list meaningful
            // without asking the shop for a second, different number.
            reorderLevel: Math.max(1, Math.round(input.expectedMin)),
            unit: input.unit,
            saleStep: qtyIn(input.saleStep),
            fabric: {
              create: { designId: created.id, colorName: colour.colorName, colorHex: colour.colorHex },
            },
          },
        });

        if (colour.openingFullBundles > 0 || colour.openingPartUsed > 0) {
          await createOpeningBundles(tx, req.user!, {
            partId: part.id,
            fullBundles: colour.openingFullBundles,
            partUsedRemaining: colour.openingPartUsed > 0 ? qtyIn(colour.openingPartUsed) : null,
            nominalUnits: qtyIn(input.nominalPerBundle),
            expectedMin: qtyIn(input.expectedMin),
            expectedMax: qtyIn(input.expectedMax),
            costPerUnit: colour.costPrice ? new Prisma.Decimal(colour.costPrice) : new Prisma.Decimal(input.costPrice),
          });
        }
      }

      return tx.fabricDesign.findUnique({ where: { id: created.id }, include: designInclude });
    });

    await writeAudit({
      user: req.user!,
      action: 'FABRIC_DESIGN_CREATE',
      entityType: 'FabricDesign',
      entityId: design!.id,
      after: { name: input.name, unit: input.unit, colours: input.colours.map((c) => c.colorName) },
    });

    res.status(201).json(serializeDesignWithColours(design, true));
  } catch (err: any) {
    res.status(400).json({ error: err.message ?? 'Could not add that fabric' });
  }
});

/**
 * PUT /api/fabric/designs/:id — edit the cloth's shared setup.
 *
 * Colours are added and removed through their own endpoints, so this never
 * silently deletes stock by leaving a colour out of the payload.
 */
const designUpdateSchema = checkBundleRange(designFields);

router.put('/designs/:id', requireRole(Role.ADMIN), async (req, res) => {
  const id = req.params.id as string;
  const parsed = designUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const input = parsed.data;

  const before = await prisma.fabricDesign.findUnique({ where: { id }, include: { colours: true } });
  if (!before) return res.status(404).json({ error: 'That fabric no longer exists' });

  const design = await prisma.$transaction(async (tx) => {
    const updated = await tx.fabricDesign.update({
      where: { id },
      data: {
        name: input.name,
        unit: input.unit,
        saleStep: qtyIn(input.saleStep),
        tailorPrice: input.tailorPrice == null ? null : new Prisma.Decimal(input.tailorPrice),
        nominalPerBundle: qtyIn(input.nominalPerBundle),
        expectedMin: qtyIn(input.expectedMin),
        expectedMax: qtyIn(input.expectedMax),
        lowBundleLevel: input.lowBundleLevel,
      },
    });

    // Every colour carries a copy of the shared settings so the till never has
    // to look a design up. Renaming the cloth renames its colours with it, and
    // changing the trade price changes it for every colour at once.
    for (const colour of before.colours) {
      await tx.part.update({
        where: { id: colour.partId },
        data: {
          name: colourPartName(input.name, colour.colorName),
          unit: input.unit,
          saleStep: qtyIn(input.saleStep),
          tailorPrice: input.tailorPrice == null ? null : new Prisma.Decimal(input.tailorPrice),
          reorderLevel: Math.max(1, Math.round(input.expectedMin)),
        },
      });
    }

    return tx.fabricDesign.findUnique({ where: { id: updated.id }, include: designInclude });
  });

  await writeAudit({
    user: req.user!,
    action: 'FABRIC_DESIGN_UPDATE',
    entityType: 'FabricDesign',
    entityId: id,
    before: serializeDesign(before),
    after: serializeDesign(design),
  });
  res.json(serializeDesignWithColours(design, true));
});

/* ----------------------------------------------------------------- colours */

/** POST /api/fabric/designs/:id/colours — same cloth, another colour. */
router.post('/designs/:id/colours', requireRole(Role.ADMIN), async (req, res) => {
  const designId = req.params.id as string;
  const parsed = colourSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const input = parsed.data;

  const design = await prisma.fabricDesign.findUnique({ where: { id: designId }, include: { colours: true } });
  if (!design) return res.status(404).json({ error: 'That fabric no longer exists' });

  // Matched case-insensitively but reported using the name already on record,
  // so "emerald" is answered with the "Emerald" the shop actually has.
  const clash = design.colours.find((c) => c.colorName.toLowerCase() === input.colorName.trim().toLowerCase());
  if (clash) {
    return res.status(409).json({ error: `${design.name} already has a colour called ${clash.colorName}.` });
  }

  // A new colour inherits the cloth's price unless told otherwise — the first
  // colour's price is the fair default, since they are the same cloth.
  const sibling = design.colours[0]
    ? await prisma.part.findUnique({ where: { id: design.colours[0].partId } })
    : null;

  try {
    const sku = await uniqueSku(design.name, input.colorName);

    const part = await prisma.$transaction(async (tx) => {
      const created = await tx.part.create({
        data: {
          sku,
          name: colourPartName(design.name, input.colorName),
          categoryId: sibling?.categoryId ?? null,
          costPrice: new Prisma.Decimal(input.costPrice ?? sibling?.costPrice ?? 0),
          sellPrice: new Prisma.Decimal(input.sellPrice ?? sibling?.sellPrice ?? 0),
          quantity: 0,
          tailorPrice: design.tailorPrice,
          reorderLevel: Math.max(1, Math.round(Number(design.expectedMin))),
          unit: design.unit,
          saleStep: design.saleStep,
          fabric: { create: { designId, colorName: input.colorName, colorHex: input.colorHex } },
        },
      });

      if (input.openingFullBundles > 0 || input.openingPartUsed > 0) {
        await createOpeningBundles(tx, req.user!, {
          partId: created.id,
          fullBundles: input.openingFullBundles,
          partUsedRemaining: input.openingPartUsed > 0 ? qtyIn(input.openingPartUsed) : null,
          nominalUnits: design.nominalPerBundle,
          expectedMin: design.expectedMin,
          expectedMax: design.expectedMax,
          costPerUnit: created.costPrice,
        });
      }

      return created;
    });

    await writeAudit({
      user: req.user!,
      action: 'FABRIC_COLOUR_ADD',
      entityType: 'FabricDesign',
      entityId: designId,
      after: { colour: input.colorName, sku, partId: part.id },
    });

    res.status(201).json({ ok: true, partId: part.id, sku });
  } catch (err: any) {
    res.status(400).json({ error: err.message ?? 'Could not add that colour' });
  }
});

/**
 * DELETE /api/fabric/colours/:partId — take a colour off the books.
 *
 * The product is deactivated rather than deleted, exactly as removing an
 * ordinary product does, so its past sales keep pointing at something real.
 */
router.delete('/colours/:partId', requireRole(Role.ADMIN), async (req, res) => {
  const partId = req.params.partId as string;
  const part = await prisma.part.findUnique({ where: { id: partId }, include: { fabric: true } });
  if (!part?.fabric) return res.status(404).json({ error: 'That product is not a fabric colour' });

  if (part.quantity.greaterThan(0)) {
    return res.status(400).json({
      error: `There is still ${formatQty(part.quantity)} ${part.unit} of that colour in the shop. Sell or write it off first.`,
    });
  }

  await prisma.part.update({ where: { id: partId }, data: { active: false } });

  await writeAudit({
    user: req.user!,
    action: 'FABRIC_COLOUR_REMOVE',
    entityType: 'FabricDesign',
    entityId: part.fabric.designId,
    before: { colour: part.fabric.colorName, sku: part.sku },
  });
  res.json({ ok: true });
});

/* -------------------------------------------------------------- bundles */

const receiveSchema = z.object({
  count: z.number().int().positive().max(200),
  nominalUnits: z.number().positive(),
  expectedMin: z.number().positive(),
  expectedMax: z.number().positive(),
  costPerUnit: z.number().nonnegative().optional(),
  supplier: z.string().optional(),
  note: z.string().optional(),
});

/** POST /api/fabric/parts/:partId/bundles — a delivery of one colour. */
router.post('/parts/:partId/bundles', requireRole(Role.ADMIN), async (req, res) => {
  const partId = req.params.partId as string;
  const parsed = receiveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const input = parsed.data;

  if (input.expectedMin > input.expectedMax) {
    return res.status(400).json({ error: 'The fewest per bundle cannot be more than the most' });
  }

  const part = await prisma.part.findUnique({ where: { id: partId }, include: { fabric: true } });
  if (!part?.fabric) return res.status(404).json({ error: 'That product is not set up as a fabric' });

  try {
    const result = await prisma.$transaction((tx) =>
      receiveBundles(tx, req.user!, {
        partId,
        count: input.count,
        nominalUnits: qtyIn(input.nominalUnits),
        expectedMin: qtyIn(input.expectedMin),
        expectedMax: qtyIn(input.expectedMax),
        costPerUnit: input.costPerUnit === undefined ? null : new Prisma.Decimal(input.costPerUnit),
        supplier: input.supplier || null,
        note: input.note || null,
      }),
    );

    await writeAudit({
      user: req.user!,
      action: 'FABRIC_BUNDLES_RECEIVE',
      entityType: 'Part',
      entityId: partId,
      after: {
        bundles: input.count,
        firstCode: result.firstCode,
        unitsAdded: qtyOut(result.added),
        nominalUnits: input.nominalUnits,
      },
    });

    res.status(201).json({ ok: true, firstCode: result.firstCode, quantity: qtyOut(result.quantity) });
  } catch (err: any) {
    res.status(400).json({ error: err.message ?? 'Could not record the delivery' });
  }
});

/**
 * POST /api/fabric/bundles/:id/finish — "this roll has just run out".
 *
 * Open to sales staff on purpose. The person holding the empty roll is the one
 * who knows, and making them wait for an owner leaves the count wrong all day.
 * Their name goes on the stock movement either way.
 */
router.post('/bundles/:id/finish', async (req, res) => {
  try {
    const result = await prisma.$transaction((tx) => finishBundle(tx, req.user!, req.params.id as string));

    await writeAudit({
      user: req.user!,
      action: 'FABRIC_BUNDLE_FINISH',
      entityType: 'Part',
      entityId: result.bundle.partId,
      before: { bundle: result.bundle.code, remaining: qtyOut(result.bundle.remaining) },
      after: {
        bundle: result.bundle.code,
        heldInTheEnd: qtyOut(result.bundle.dispensed),
        writtenOff: qtyOut(result.shortfall),
      },
    });

    res.json({
      ok: true,
      writtenOff: qtyOut(result.shortfall),
      quantity: qtyOut(result.quantity),
      message: result.shortfall.greaterThan(0)
        ? `Bundle ${result.bundle.code} came up ${formatQty(result.shortfall)} short.`
        : `Bundle ${result.bundle.code} is closed.`,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message ?? 'Could not close that bundle' });
  }
});

const adjustSchema = z.object({
  /** Negative for damage or loss, positive when a bundle holds more than the
      books say. Never zero — an adjustment of nothing is a mistake. */
  delta: z.number().refine((n) => n !== 0, 'Enter how much cloth to add or take off'),
  reason: z.string().min(1, 'Say what happened — this is a stock correction'),
});

/** POST /api/fabric/bundles/:id/adjust — damage, loss, or cloth found. */
router.post('/bundles/:id/adjust', requireRole(Role.ADMIN), async (req, res) => {
  const parsed = adjustSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { delta, reason } = parsed.data;

  try {
    const result = await prisma.$transaction((tx) =>
      adjustBundle(tx, req.user!, req.params.id as string, qtyIn(delta), reason, delta < 0),
    );

    await writeAudit({
      user: req.user!,
      action: 'FABRIC_BUNDLE_ADJUST',
      entityType: 'Part',
      entityId: result.bundle.partId,
      before: { bundle: result.bundle.code, remaining: qtyOut(result.bundle.remaining) },
      after: { bundle: result.bundle.code, change: delta, reason },
    });

    res.json({ ok: true, quantity: qtyOut(result.quantity) });
  } catch (err: any) {
    res.status(400).json({ error: err.message ?? 'Could not correct that bundle' });
  }
});

/** GET /api/fabric/summary — the dashboard's fabric card. */
router.get('/summary', requireRole(Role.ADMIN), async (_req, res) => {
  const designs = await prisma.fabricDesign.findMany({ include: designInclude, orderBy: { name: 'asc' } });

  const needsAttention: any[] = [];
  let totalBundles = 0;
  let colourCount = 0;

  for (const design of designs) {
    for (const colour of design.colours) {
      if (!colour.part.active) continue;
      colourCount += 1;
      totalBundles += colour.part.fabricBundles.filter((b) => b.status !== FabricBundleStatus.FINISHED).length;

      const summary = summariseBundles(colour.part.fabricBundles, design);
      if (summary.lowOnBundles || summary.openBundleFinishing || summary.onHand <= 0) {
        needsAttention.push({
          partId: colour.partId,
          designId: design.id,
          designName: design.name,
          colorName: colour.colorName,
          colorHex: colour.colorHex,
          unit: design.unit,
          ...summary,
        });
      }
    }
  }

  res.json({
    designCount: designs.length,
    colourCount,
    totalBundles,
    // Only what needs a decision today, so the card stays short enough to read.
    needsAttention: needsAttention.slice(0, 10),
  });
});

export default router;
