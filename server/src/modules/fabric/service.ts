import { FabricBundleStatus, MovementType, Prisma } from '@prisma/client';
import { formatQty, moneyRound, qtyOut } from '../../utils/quantity';

/**
 * All the bundle arithmetic, in one place, in Decimal.
 *
 * The rule every function here keeps: a fabric product's `parts.quantity` is
 * always exactly the sum of `remaining` across its bundles. That invariant is
 * what lets the rest of the app — the dashboard, the low-stock filter, the
 * "8 yards left" on a checkout card, the inventory value — carry on working
 * without knowing bundles exist at all.
 *
 * Every correction is also written to the ordinary stock movement ledger, so
 * cloth that vanishes or appears is as auditable as any other stock change.
 */

type Tx = Prisma.TransactionClient;

interface Actor {
  id: string;
  name: string;
}

export interface PlannedCut {
  bundleId: string;
  bundleCode: number;
  quantity: Prisma.Decimal;
  /** True when this cut emptied the bundle — the till says so on the receipt
      screen, which is the cashier's cue to reach for the next one. */
  finishedIt: boolean;
}

/** Bundles are worked oldest-first, and part-used ones before untouched ones,
    so a shop never has three rolls of the same cloth open at once. */
function cuttingOrder<T extends { status: FabricBundleStatus; code: number }>(bundles: T[]): T[] {
  const byCode = [...bundles].sort((a, b) => a.code - b.code);
  return [
    ...byCode.filter((b) => b.status === FabricBundleStatus.OPEN),
    ...byCode.filter((b) => b.status === FabricBundleStatus.SEALED),
  ];
}

async function nextBundleCode(tx: Tx, partId: string): Promise<number> {
  const highest = await tx.fabricBundle.aggregate({ where: { partId }, _max: { code: true } });
  return (highest._max.code ?? 0) + 1;
}

/** Re-derives the product's stock from its bundles. Called after anything
    that moves cloth, so the two can never drift apart. */
async function syncPartQuantity(tx: Tx, partId: string): Promise<Prisma.Decimal> {
  const total = await tx.fabricBundle.aggregate({ where: { partId }, _sum: { remaining: true } });
  const quantity = total._sum.remaining ?? new Prisma.Decimal(0);
  await tx.part.update({ where: { id: partId }, data: { quantity } });
  return quantity;
}

/**
 * Takes `quantity` off this product's bundles, oldest first, and says which
 * bundles it came from.
 *
 * A single sale can span two bundles — a customer asks for 5 yards when 3 are
 * left on the open roll — which is exactly why this returns a list.
 */
export async function consumeFromBundles(
  tx: Tx,
  partId: string,
  quantity: Prisma.Decimal,
  partName: string,
): Promise<PlannedCut[]> {
  const available = await tx.fabricBundle.findMany({
    where: { partId, status: { in: [FabricBundleStatus.SEALED, FabricBundleStatus.OPEN] } },
  });

  const cuts: PlannedCut[] = [];
  let left = quantity;

  for (const bundle of cuttingOrder(available)) {
    if (left.lessThanOrEqualTo(0)) break;
    if (bundle.remaining.lessThanOrEqualTo(0)) continue;

    const take = Prisma.Decimal.min(left, bundle.remaining);
    const remaining = bundle.remaining.sub(take);
    const emptied = remaining.lessThanOrEqualTo(0);

    await tx.fabricBundle.update({
      where: { id: bundle.id },
      data: {
        remaining,
        dispensed: bundle.dispensed.add(take),
        status: emptied ? FabricBundleStatus.FINISHED : FabricBundleStatus.OPEN,
        finishedAt: emptied ? new Date() : null,
      },
    });

    cuts.push({ bundleId: bundle.id, bundleCode: bundle.code, quantity: take, finishedIt: emptied });
    left = left.sub(take);
  }

  if (left.greaterThan(0)) {
    throw new Error(`Not enough ${partName} on the bundles — ${formatQty(left)} short.`);
  }

  return cuts;
}

/**
 * Puts cloth back on the bundles it came off, for a voided sale.
 *
 * A bundle that had been finished is reopened: the sale is being undone, so
 * the cloth is back on the shelf and the bundle is no longer spent.
 */
export async function restoreCutsForSaleItems(tx: Tx, saleItemIds: string[]): Promise<void> {
  if (saleItemIds.length === 0) return;

  const cuts = await tx.fabricCut.findMany({
    where: { saleItemId: { in: saleItemIds } },
    include: { bundle: true },
  });

  for (const cut of cuts) {
    const dispensed = cut.bundle.dispensed.sub(cut.quantity);
    await tx.fabricBundle.update({
      where: { id: cut.bundleId },
      data: {
        remaining: cut.bundle.remaining.add(cut.quantity),
        dispensed,
        // Back to untouched if the void undid the only cut ever taken off it.
        status: dispensed.lessThanOrEqualTo(0) ? FabricBundleStatus.SEALED : FabricBundleStatus.OPEN,
        finishedAt: null,
      },
    });
  }

  // Cuts are deleted rather than kept as history: the sale that created them
  // is voided, and leaving them behind would double-count on a second void.
  await tx.fabricCut.deleteMany({ where: { saleItemId: { in: saleItemIds } } });
}

/** Receiving a delivery: N bundles of the same cloth, on the same day. */
export async function receiveBundles(
  tx: Tx,
  actor: Actor,
  input: {
    partId: string;
    count: number;
    nominalUnits: Prisma.Decimal;
    expectedMin: Prisma.Decimal;
    expectedMax: Prisma.Decimal;
    costPerUnit?: Prisma.Decimal | null;
    supplier?: string | null;
    note?: string | null;
  },
) {
  const firstCode = await nextBundleCode(tx, input.partId);

  for (let i = 0; i < input.count; i += 1) {
    await tx.fabricBundle.create({
      data: {
        partId: input.partId,
        code: firstCode + i,
        status: FabricBundleStatus.SEALED,
        nominalUnits: input.nominalUnits,
        expectedMin: input.expectedMin,
        expectedMax: input.expectedMax,
        remaining: input.nominalUnits,
        costPerUnit: input.costPerUnit ?? null,
        supplier: input.supplier ?? null,
        note: input.note ?? null,
      },
    });
  }

  const added = input.nominalUnits.mul(input.count);
  await tx.stockMovement.create({
    data: {
      partId: input.partId,
      type: MovementType.RESTOCK,
      quantityChange: added,
      note:
        input.count === 1
          ? `Received bundle ${firstCode}`
          : `Received bundles ${firstCode}–${firstCode + input.count - 1}`,
      userId: actor.id,
      userName: actor.name,
    },
  });

  const quantity = await syncPartQuantity(tx, input.partId);
  return { firstCode, added, quantity };
}

/**
 * "This bundle has just run out."
 *
 * Whatever the books still say is on it never existed — the bundle held less
 * than the label claimed, which is the whole reason bundles carry an expected
 * range rather than a number. The phantom cloth is written off through the
 * ordinary stock ledger so the correction is visible in Activity.
 */
export async function finishBundle(tx: Tx, actor: Actor, bundleId: string) {
  const bundle = await tx.fabricBundle.findUnique({ where: { id: bundleId } });
  if (!bundle) throw new Error('That bundle no longer exists');
  if (bundle.status === FabricBundleStatus.FINISHED) throw new Error('That bundle is already finished');

  const shortfall = bundle.remaining;

  await tx.fabricBundle.update({
    where: { id: bundleId },
    data: { remaining: 0, status: FabricBundleStatus.FINISHED, finishedAt: new Date() },
  });

  if (shortfall.greaterThan(0)) {
    await tx.stockMovement.create({
      data: {
        partId: bundle.partId,
        type: MovementType.ADJUSTMENT,
        quantityChange: shortfall.negated(),
        note: `Bundle ${bundle.code} finished ${formatQty(shortfall)} short of its expected ${formatQty(bundle.nominalUnits)}`,
        userId: actor.id,
        userName: actor.name,
      },
    });
  }

  const quantity = await syncPartQuantity(tx, bundle.partId);
  return { bundle, shortfall, quantity };
}

/**
 * Correcting the cloth believed to be on a bundle: damage and loss (negative),
 * or a bundle that turned out to hold more than expected (positive).
 */
export async function adjustBundle(
  tx: Tx,
  actor: Actor,
  bundleId: string,
  delta: Prisma.Decimal,
  reason: string,
  /** Damage is cloth that really existed and was lost, so it counts towards
      what the bundle yielded. Finding more does not — that cloth is still
      there and will be counted when it is sold. */
  countsAsDispensed: boolean,
) {
  const bundle = await tx.fabricBundle.findUnique({ where: { id: bundleId } });
  if (!bundle) throw new Error('That bundle no longer exists');

  const remaining = bundle.remaining.add(delta);
  if (remaining.isNegative()) {
    throw new Error(`Bundle ${bundle.code} only has ${formatQty(bundle.remaining)} left.`);
  }

  await tx.fabricBundle.update({
    where: { id: bundleId },
    data: {
      remaining,
      dispensed: countsAsDispensed ? bundle.dispensed.sub(delta) : bundle.dispensed,
      status: remaining.isZero() ? FabricBundleStatus.FINISHED : FabricBundleStatus.OPEN,
      finishedAt: remaining.isZero() ? new Date() : null,
    },
  });

  await tx.stockMovement.create({
    data: {
      partId: bundle.partId,
      type: MovementType.ADJUSTMENT,
      quantityChange: delta,
      note: `Bundle ${bundle.code}: ${reason}`,
      userId: actor.id,
      userName: actor.name,
    },
  });

  const quantity = await syncPartQuantity(tx, bundle.partId);
  return { bundle, quantity };
}

/**
 * The cloth a shop already has on the shelf when it first sets this up.
 *
 * Recorded the way it physically is — some untouched bundles, and usually one
 * roll already been cut into — rather than as one lump. Full bundles are
 * treated as real: when they run out they will report their true yield. Only
 * the part-used roll is flagged as opening stock, because nobody knows how
 * much was cut off it before today.
 */
export async function createOpeningBundles(
  tx: Tx,
  actor: Actor,
  input: {
    partId: string;
    fullBundles: number;
    partUsedRemaining: Prisma.Decimal | null;
    nominalUnits: Prisma.Decimal;
    expectedMin: Prisma.Decimal;
    expectedMax: Prisma.Decimal;
    costPerUnit?: Prisma.Decimal | null;
  },
) {
  const shared = {
    partId: input.partId,
    nominalUnits: input.nominalUnits,
    expectedMin: input.expectedMin,
    expectedMax: input.expectedMax,
    costPerUnit: input.costPerUnit ?? null,
  };

  let code = await nextBundleCode(tx, input.partId);
  let added = new Prisma.Decimal(0);

  if (input.partUsedRemaining?.greaterThan(0)) {
    // Oldest first, so the roll already on the counter is the one cut from.
    await tx.fabricBundle.create({
      data: {
        ...shared,
        code,
        status: FabricBundleStatus.OPEN,
        remaining: input.partUsedRemaining,
        openingStock: true,
        note: 'Roll already open when this fabric was set up',
      },
    });
    added = added.add(input.partUsedRemaining);
    code += 1;
  }

  for (let i = 0; i < input.fullBundles; i += 1) {
    await tx.fabricBundle.create({
      data: { ...shared, code, status: FabricBundleStatus.SEALED, remaining: input.nominalUnits },
    });
    added = added.add(input.nominalUnits);
    code += 1;
  }

  if (added.greaterThan(0)) {
    await tx.stockMovement.create({
      data: {
        partId: input.partId,
        type: MovementType.RESTOCK,
        quantityChange: added,
        note: 'Stock already in the shop when this fabric was set up',
        userId: actor.id,
        userName: actor.name,
      },
    });
  }

  await syncPartQuantity(tx, input.partId);
  return added;
}

/* ------------------------------------------------------------- serializing */

/** Quantities go out as plain numbers; money keeps its exact string form. */
export function serializeFabricDetail(detail: any) {
  if (!detail) return null;
  return {
    partId: detail.partId,
    designId: detail.designId,
    // Included when the caller asked for the design, so a checkout tile can
    // group colours without a second request.
    designName: detail.design?.name,
    colorName: detail.colorName,
    colorHex: detail.colorHex,
  };
}

export function serializeDesign(design: any) {
  return {
    id: design.id,
    name: design.name,
    unit: design.unit,
    saleStep: qtyOut(design.saleStep),
    tailorPrice: design.tailorPrice ? design.tailorPrice.toString() : null,
    nominalPerBundle: qtyOut(design.nominalPerBundle),
    expectedMin: qtyOut(design.expectedMin),
    expectedMax: qtyOut(design.expectedMax),
    lowBundleLevel: design.lowBundleLevel,
  };
}

/** "Ankara Hollandais 402 · Red" — what shows on a receipt, where the design
    name alone would not say which cloth left the shop. */
export function colourPartName(designName: string, colorName: string): string {
  return `${designName} · ${colorName}`;
}

export function serializeBundle(bundle: any) {
  return {
    id: bundle.id,
    partId: bundle.partId,
    code: bundle.code,
    status: bundle.status,
    nominalUnits: qtyOut(bundle.nominalUnits),
    expectedMin: qtyOut(bundle.expectedMin),
    expectedMax: qtyOut(bundle.expectedMax),
    remaining: qtyOut(bundle.remaining),
    dispensed: qtyOut(bundle.dispensed),
    costPerUnit: bundle.costPerUnit ? bundle.costPerUnit.toString() : null,
    supplier: bundle.supplier,
    note: bundle.note,
    openingStock: bundle.openingStock,
    receivedAt: bundle.receivedAt,
    finishedAt: bundle.finishedAt,
  };
}

/**
 * The one number a fabric seller actually wants: is this cloth about to run
 * out, and how sure are we? Sealed bundles are counted at their nominal; the
 * open roll is reported as a range, because that is genuinely all anyone knows
 * until it runs out.
 */
export function summariseBundles(bundles: any[], design: any) {
  const sealed = bundles.filter((b) => b.status === FabricBundleStatus.SEALED);
  const open = bundles.filter((b) => b.status === FabricBundleStatus.OPEN);
  const finished = bundles.filter((b) => b.status === FabricBundleStatus.FINISHED);

  const onHand = bundles.reduce((sum: Prisma.Decimal, b) => sum.add(b.remaining), new Prisma.Decimal(0));

  // What the finished bundles turned out to hold — the shop's real yield,
  // which is usually a little under whatever the supplier calls a bundle.
  // The opening-stock placeholder is excluded: it was a part-used shelf, not
  // a bundle, and averaging it in would understate what a real one holds.
  const yields = finished.filter((b) => !b.openingStock).map((b) => b.dispensed);
  const averageYield = yields.length
    ? yields.reduce((sum: Prisma.Decimal, y: Prisma.Decimal) => sum.add(y), new Prisma.Decimal(0)).div(yields.length)
    : null;

  // The open roll's pessimistic estimate: how much is left if this bundle
  // turns out to be at the bottom of its expected range.
  const openRoll = open[0] ?? null;
  const openLeastLikelyLeft = openRoll
    ? Prisma.Decimal.max(openRoll.expectedMin.sub(openRoll.dispensed), new Prisma.Decimal(0))
    : null;

  const lowBundleLevel = design?.lowBundleLevel ?? 1;

  // "About to finish" has to fire while there is still time to fetch the next
  // roll — a warning that arrives at the last yard is no warning at all. Two
  // units, or a tenth of a bundle for the bigger ones, is about one more
  // customer's worth of cloth.
  const finishingThreshold = openRoll
    ? Prisma.Decimal.max(new Prisma.Decimal(2), openRoll.nominalUnits.mul('0.1'))
    : null;

  return {
    onHand: qtyOut(onHand),
    sealedCount: sealed.length,
    openCount: open.length,
    finishedCount: finished.length,
    averageYield: averageYield ? qtyOut(averageYield.toDecimalPlaces(2)) : null,
    yieldSampleSize: yields.length,
    openBundle: openRoll
      ? {
          id: openRoll.id,
          code: openRoll.code,
          remaining: qtyOut(openRoll.remaining),
          dispensed: qtyOut(openRoll.dispensed),
          nominalUnits: qtyOut(openRoll.nominalUnits),
          expectedMin: qtyOut(openRoll.expectedMin),
          expectedMax: qtyOut(openRoll.expectedMax),
          leastLikelyLeft: qtyOut(openLeastLikelyLeft!),
        }
      : null,
    // Two independent warnings, because they mean different things: one says
    // "reach for the next roll", the other says "reorder from the supplier".
    openBundleFinishing: openRoll ? openLeastLikelyLeft!.lessThanOrEqualTo(finishingThreshold!) : false,
    lowOnBundles: sealed.length <= lowBundleLevel,
    stockValue: bundles
      .filter((b) => b.costPerUnit)
      .reduce((sum: Prisma.Decimal, b) => sum.add(moneyRound(b.remaining.mul(b.costPerUnit))), new Prisma.Decimal(0))
      .toString(),
  };
}
