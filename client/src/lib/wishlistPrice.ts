import { getSizeOptions } from "@/lib/productSize";

type PriceableProduct = Parameters<typeof getSizeOptions>[0];

/**
 * Price shown on the wishlist: the live catalog price (Firestore, code catalog as
 * fallback) for the size "Add to Cart" uses (the first size option), so it matches
 * what the cart charges. The price cached in localStorage when the item was saved is
 * only used while the product has not loaded, or if it is no longer in the catalog.
 */
export function wishlistDisplayPrice(
  product: PriceableProduct | undefined,
  cachedPrice: number
): number {
  if (product) {
    const live = getSizeOptions(product)[0]?.priceUSD;
    if (typeof live === "number" && Number.isFinite(live) && live > 0) return live;
  }
  return cachedPrice;
}
