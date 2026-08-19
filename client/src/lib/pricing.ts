import type { Customer, Product } from '../types';

/**
 * Which price a customer is being asked, and how low it may go.
 *
 * A tailor price is not a discount taken off afterwards — it is simply this
 * customer's price. Keeping that idea in one place means the till, the cart
 * and the checkout all start from the same number, and the floor is always
 * measured from the price actually being asked.
 */

/** Is this sale being rung up at trade prices? */
export function isTailorSale(customer: Customer | null): boolean {
  return !!customer?.isTailor;
}

/** What this customer is asked for one unit of this product. */
export function askingPrice(product: Product, customer: Customer | null): number {
  if (isTailorSale(customer) && product.tailorPrice != null) return Number(product.tailorPrice);
  return Number(product.sellPrice);
}

/** Does this product actually have a separate price for tailors? */
export function hasTailorPrice(product: Product): boolean {
  return product.tailorPrice != null && Number(product.tailorPrice) < Number(product.sellPrice);
}

/** The lowest the current user may agree to, measured from the asking price. */
export function priceFloor(product: Product, customer: Customer | null): number {
  const floor =
    isTailorSale(customer) && product.tailorPrice != null ? product.tailorMinPrice : product.minPrice;
  return Number(floor ?? 0);
}
