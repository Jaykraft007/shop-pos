import { Prisma, Role } from '@prisma/client';
import { moneyRound } from './quantity';

/**
 * How low a price may go, in one place.
 *
 * Keeping the whole rule here rather than spread through the checkout means
 * the till, the error message and any future report all read the same limit —
 * a floor that is enforced in one place and displayed from another is a floor
 * that eventually disagrees with itself.
 */

/**
 * Which price this line starts from.
 *
 * A tailor price is not a discount applied afterwards — it is simply the price
 * this customer is being asked. Everything downstream, the negotiation floor
 * included, then measures against it, so a tailor who haggles gets the same
 * protection from the same rule rather than a second set of them.
 */
export function askingPrice(
  sellPrice: Prisma.Decimal,
  tailorPrice: Prisma.Decimal | null,
  isTailor: boolean,
): Prisma.Decimal {
  return isTailor && tailorPrice ? tailorPrice : sellPrice;
}

export interface PriceLimit {
  /** The lowest this may be sold for. */
  floor: Prisma.Decimal;
  /** Why it stops there — shown at the till so a refusal is never a mystery. */
  reason: 'cost' | 'percent' | 'none';
}

/**
 * The owner is not bound by any of this: it is their shop and their money, so
 * they can sell at whatever they like. Everyone else is held to two limits,
 * and the tighter one wins.
 *
 * The cost floor is the important one and it costs nothing to run — the cost
 * price is already on every product, and selling under it is not a
 * negotiation, it is a loss.
 */
export function priceFloor(
  role: Role,
  listPrice: Prisma.Decimal,
  costPrice: Prisma.Decimal,
  maxPercent: Prisma.Decimal,
): PriceLimit {
  if (role === Role.ADMIN) return { floor: new Prisma.Decimal(0), reason: 'none' };

  const byPercent = moneyRound(listPrice.mul(new Prisma.Decimal(100).sub(maxPercent)).div(100));

  // A product with no cost recorded has nothing to protect, so the percentage
  // stands alone rather than pinning the floor to zero.
  if (costPrice.greaterThan(0) && costPrice.greaterThan(byPercent)) {
    return { floor: costPrice, reason: 'cost' };
  }
  return { floor: byPercent, reason: 'percent' };
}

const naira = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' });

/** Money inside a message the cashier reads, in the same shape as the screen. */
function formatMoney(value: Prisma.Decimal): string {
  return naira.format(value.toNumber());
}

/** Says what is wrong with an agreed price, or null when it is allowed. */
export function checkAgreedPrice(
  agreed: Prisma.Decimal,
  listPrice: Prisma.Decimal,
  limit: PriceLimit,
  productName: string,
): string | null {
  if (agreed.isNegative()) return `A price cannot be negative.`;

  // Only ever downwards. Letting a cashier charge above the asking price is
  // how a customer gets overcharged and the difference walks out of the shop.
  if (agreed.greaterThan(listPrice)) {
    return `${productName} cannot be sold above its price of ${formatMoney(listPrice)}.`;
  }

  if (agreed.lessThan(limit.floor)) {
    // Deliberately never says *why* it stops there. When the cost price is
    // the binding limit, explaining that would tell a cashier what the shop
    // pays for its stock — which the sales role is not shown anywhere else.
    return `${productName} cannot go below ${formatMoney(limit.floor)}. The owner has to approve a lower price.`;
  }
  return null;
}
