import { bottlesInBundle, type ParsedBundle } from "./bundle-pricing.js";

/**
 * Multi-bottle bundle pricing already includes a discount, so promotion codes
 * (Daily Fire or a code typed on Stripe's page) are never combined with it.
 */
export const BUNDLE_PROMO_NOTE =
  "Multi-bottle bundle pricing already includes savings and cannot be combined with promotion codes.";

/** True when any cart line is a multi-bottle bundle (Prime cycle bundle, pack, or mixed bundle). */
export function cartHasMultiBottleBundle(
  items: ReadonlyArray<{ bundle?: ParsedBundle | null }>
): boolean {
  return items.some((item) => bottlesInBundle(item.bundle ?? null) > 1);
}
