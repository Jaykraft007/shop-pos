import { Prisma } from '@prisma/client';

/**
 * Quantities are decimals in the database so cloth can be sold by the half
 * yard, but they leave this API as plain JSON numbers.
 *
 * That is deliberate. Money stays an exact decimal string because rounding it
 * loses real value; a quantity is small enough to be exact in a JSON number,
 * so every screen that already treats `quantity` as a number keeps working
 * without a single change. All arithmetic that decides what a shop owns or
 * owes happens here, in Decimal, never in the browser.
 */

/** Matches Decimal(14,3) in the database — halves, quarters and eighths. */
export const QTY_DP = 3;

/** Wire -> database. Fixes the value to the stored precision before any
    arithmetic touches it, so a stray 0.30000000000000004 can never be saved. */
export function qtyIn(value: number | string): Prisma.Decimal {
  return new Prisma.Decimal(value).toDecimalPlaces(QTY_DP);
}

/** Database -> wire. */
export function qtyOut(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

/** Rounds to kobo the one same way everywhere, so the lines on a receipt
    always add up to the total printed underneath them. */
export function moneyRound(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * Is this quantity a whole multiple of what the product is sold in?
 *
 * Guards the till against 1.3 yards on cloth cut in halves, and against 2.5
 * of anything counted in pieces. Done in Decimal because 1.5 / 0.5 in binary
 * floating point is not reliably a whole number.
 */
export function isStepMultiple(quantity: Prisma.Decimal, step: Prisma.Decimal): boolean {
  if (step.lessThanOrEqualTo(0)) return true;
  return quantity.dividedBy(step).modulo(1).isZero();
}

/** "1.5" -> "1½", for error messages the server sends to the till. */
export function formatQty(value: Prisma.Decimal | number): string {
  const n = qtyOut(value);
  const whole = Math.floor(n);
  const fraction = n - whole;
  const glyph =
    Math.abs(fraction - 0.5) < 1e-9 ? '½' : Math.abs(fraction - 0.25) < 1e-9 ? '¼' : Math.abs(fraction - 0.75) < 1e-9 ? '¾' : '';
  if (!glyph) return String(Number(n.toFixed(QTY_DP)));
  return whole === 0 ? glyph : `${whole}${glyph}`;
}
