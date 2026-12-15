/**
 * Store-wide commerce settings: shipping threshold and cycle bundles.
 *
 * ONE place to change these numbers. Both the browser (banners, cart, product
 * page) and the server (/api/stripe/create-checkout-session) read this file, so
 * what the shopper sees is exactly what Stripe charges.
 *
 * Current values (2026-11-20 price update):
 *   - flat $11.98 shipping, free at or above $155 merchandise subtotal
 *   - Multi-bottle deals are Prime Peptide only (Julia, 2026-11-20): 2 bottles
 *     at 4.4% off and 3 bottles at 8% off the same bottles bought separately,
 *     rounded DOWN to a whole dollar, so the shown (floored) percent is never
 *     below 4.4% / 8% ($144 → $275 / $397).
 *   - Khavinson (20/60 products) has no multi-bottle deals: 2 × 60, 3 × 60 and
 *     60 + 20 packs are all retired (sizePairPacks is empty).
 *
 * Single-bottle prices are NOT set here. They come from Firestore `products`
 * (code catalog fallback) and are never changed by this file.
 *
 * Per-product overrides (Firestore-compatible, optional, on `products/{id}`):
 *   bundlesEnabled: false              → no bundles for that product
 *   bundleDiscountsUSD: { "2": 5, "3": 9 } → per-bottle dollar discount for that
 *     product's 2/3-bottle bundle instead of the percent (none set in Firestore
 *     as of 2026-11-20). Overrides must also stay inside BUNDLE_DISCOUNT_LIMITS_USD.
 */

export type BundleTierConfig = {
  /** Bottles in the bundle (2 or 3). */
  bottles: 2 | 3;
  /** Percent off the bottles bought separately; the deal is rounded DOWN to a whole dollar. */
  percentOff: number;
};

export type SizePairPackConfig = {
  kind: "2x60" | "3x60";
  bottles: 2 | 3;
  /** Percent off the same 60-cap bottles bought separately; rounded DOWN to a whole dollar. */
  percentOff: number;
};

export type CommerceConfig = {
  /** Flat customer shipping when the order does not qualify for free shipping. */
  standardShippingUSD: number;
  /** Merchandise subtotal (after bundle discounts) at or above which shipping is free. */
  freeShippingThresholdUSD: number;
  bundles: {
    enabled: boolean;
    tiers: BundleTierConfig[];
    /** 20/60 products, 60-cap size only: percent off N × 60-cap price, rounded down to a whole dollar. */
    sizePairPacks: SizePairPackConfig[];
    /**
     * Guard for very low-priced items: a bundle is only offered when the
     * discounted bottle price stays at or above this share of the single
     * price (0.8 → never more than 20% off a bottle).
     */
    minDiscountedShareOfPrice: number;
  };
};

/** Hard limits for any bundle discount, per bottle (business rule: $3–$9). */
export const BUNDLE_DISCOUNT_LIMITS_USD = { min: 3, max: 9 } as const;

/** Bundle sizes the checkout accepts. 1 = a single bottle (no bundle). */
export const BUNDLE_SIZES = [2, 3] as const;
export type BundleSize = (typeof BUNDLE_SIZES)[number];

export const COMMERCE_CONFIG: CommerceConfig = {
  standardShippingUSD: 11.98,
  freeShippingThresholdUSD: 155,
  bundles: {
    enabled: true,
    tiers: [
      { bottles: 2, percentOff: 4.4 },
      { bottles: 3, percentOff: 8 },
    ],
    // Khavinson 20/60 packs are not offered (Julia, 2026-11-20). Kept as a config slot only.
    sizePairPacks: [],
    minDiscountedShareOfPrice: 0.8,
  },
};

/** True when a per-bottle discount is a finite dollar amount inside the $3–$9 limits. */
export function isAllowedBundleDiscount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= BUNDLE_DISCOUNT_LIMITS_USD.min &&
    value <= BUNDLE_DISCOUNT_LIMITS_USD.max
  );
}

/** Whole cents, avoiding float drift (11.98 → 1198). */
export function toCents(usd: number): number {
  return Math.round(usd * 100);
}


/**
 * Deal price for bottles whose separate total is `regularCents`: `percentOff`
 * off, rounded DOWN to a whole dollar (integer math, percent in tenths), so the
 * saving is always at least `percentOff`. $360 at 4.4% → $344; $540 at 8% → $496.
 */
export function dealPriceCents(regularCents: number, percentOff: number): number {
  const keepTenthsOfPercent = 1000 - Math.round(percentOff * 10);
  return Math.floor((Math.round(regularCents) * keepTenthsOfPercent) / 100000) * 100;
}

/**
 * Countries checkout ships to (Julia, 2026-12-15: U.S. and the U.K. only; Canada is off).
 * ONE list: Stripe's allowed_countries, the cart/checkout country select, the
 * policy pages and the SEO shipping data all read it.
 *
 * - US keeps the standard rule above ($11.98, free at or above $155).
 * - Every other country has a flat rate in whole cents and NO free-shipping
 *   threshold: it costs more to send, so the $155 offer is domestic U.S. only.
 *   GB $34.00 (USPS First-Class Package International Service cost plus
 *   packaging; import VAT and duties are the buyer's, paid on delivery).
 */
export const SHIP_TO_COUNTRY_CODES = ["US", "GB"] as const;
export type ShipToCountryCode = (typeof SHIP_TO_COUNTRY_CODES)[number];
export const DEFAULT_SHIP_TO_COUNTRY: ShipToCountryCode = "US";

/** Display name as it reads in a sentence ("ships to the United Kingdom"). */
export const SHIP_TO_COUNTRY_NAMES: Record<ShipToCountryCode, string> = {
  US: "the United States",
  GB: "the United Kingdom",
};

/** Label for the country <select> on /checkout. */
export const SHIP_TO_COUNTRY_OPTION_LABELS: Record<ShipToCountryCode, string> = {
  US: "United States",
  GB: "United Kingdom",
};

/** Flat international shipping, integer cents. Not free at any subtotal. */
export const INTERNATIONAL_SHIPPING_CENTS: Record<Exclude<ShipToCountryCode, "US">, number> = {
  GB: 3400,
};

/**
 * U.K. orders are accepted only when the PRODUCT subtotal (after any discount,
 * shipping excluded) is at least this many cents. Julia, 2026-12-15: the buyer
 * pays import VAT on delivery and Pure Fire does not register for U.K. VAT,
 * which only works for consignments over GBP 135 (gov.uk).
 *
 * The store prices in USD, so this is USD with headroom for exchange swings:
 *   GBP 135 x 1.40 USD/GBP = $189.00, rounded up to $190.
 *   At today's 1.2848 (x-rates.com, 2026-12-15) $190 is GBP 147.89, about 9.6%
 *   over GBP 135. 1.40 is above every 2026 monthly average (high 1.3586, Feb).
 * Raise this if GBP/USD moves above about 1.40. ONE constant; the server check,
 * cart/checkout messages, policy page and FAQ all read it.
 */
export const UK_MIN_PRODUCT_SUBTOTAL_CENTS = 19000;

/**
 * Natural animal-tissue products: the Cytomax (A-series) natural peptide
 * complexes. The catalog text for each says it is "extracted from" animal
 * organs/tissues (or "from young calves"). Julia, 2026-12-15: these are not
 * shipped to the U.K. Explicit ids on purpose: never inferred at runtime.
 * client/src/data/products.test guards this list against the catalog text.
 * NOT included (flagged for Julia): Revilab, Prime Peptide, GPL, Mesotel
 * Ultra, Pinalex and other multi-ingredient lines whose text does not state
 * an animal-tissue source.
 */
export const ANIMAL_TISSUE_PRODUCT_IDS = [
  "bonomarlot", // bone marrow peptide complex A-20, young calves
  "bonothyrk", // parathyroid gland A-21
  "cerluten", // brain A-5, tissue of young animals
  "chelohart", // heart muscle A-14, young calves
  "chitomur", // bladder A-12, tissue of young animals
  "endoluten", // pineal gland A-8
  "glandokort", // adrenal gland A-17
  "gotratix", // muscle A-18
  "libidon", // prostate A-16, tissue of young animals
  "pielotax", // kidney A-9
  "sigumir", // cartilage and bone A-4, young animals
  "stamakort", // stomach A-10, tissue of young animals
  "suprefort", // pancreas A-1, tissue of young animals
  "svetinorm", // liver A-7, tissue of young animals
  "taxorest", // bronchial A-19, tissue of young animals
  "testoluten", // testicular A-13
  "thyreogen", // thyroid gland A-2, young calves
  "ventfort", // vascular A-3
  "visoluten", // eye tissue A-11
  "vladonix", // thymus A-6
  "zhenoluten", // ovarian A-15, tissue of young animals
] as const;

/** Product ids that cannot ship to a given country. */
export const SHIP_TO_RESTRICTED_PRODUCT_IDS: Partial<Record<ShipToCountryCode, readonly string[]>> = {
  GB: ANIMAL_TISSUE_PRODUCT_IDS,
};

/** Estimated transit shown at checkout for international orders (business days after shipment). */
export const INTERNATIONAL_DELIVERY_BUSINESS_DAYS = { min: 7, max: 21 } as const;

export const STANDARD_SHIPPING_CENTS_CONFIG = toCents(COMMERCE_CONFIG.standardShippingUSD);
export const FREE_SHIPPING_THRESHOLD_CENTS_CONFIG = toCents(COMMERCE_CONFIG.freeShippingThresholdUSD);
