import { useShopSettings } from '../../lib/useShopSettings';

/**
 * Is this shop selling cloth?
 *
 * Everything the fabric module puts on screen hangs off this. It reads the
 * same settings record the rest of the app already loads, so turning the
 * module on in Settings lights the feature up everywhere at once.
 */
export function useFabricEnabled(): boolean {
  return useShopSettings().data?.fabricEnabled ?? false;
}

/** A product is cloth when it has fabric settings attached. */
export function isFabric(product: { fabric?: unknown | null } | null | undefined): boolean {
  return !!product?.fabric;
}

/** Cloth is sold in fractions; anything counted in pieces is not. */
export function sellsInFractions(product: { saleStep?: number } | null | undefined): boolean {
  return (product?.saleStep ?? 1) < 1;
}
