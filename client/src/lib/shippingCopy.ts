/** Shopper-facing shipping copy, built from shared/commerce-config.ts (never hard-coded). */
import {
  COMMERCE_CONFIG,
  INTERNATIONAL_SHIPPING_CENTS,
  SHIP_TO_COUNTRY_NAMES,
  UK_MIN_PRODUCT_SUBTOTAL_CENTS,
} from "@shared/commerce-config";

import { formatUSD } from "@shared/format-price";

export { formatUSD };

export const FREE_SHIPPING_THRESHOLD_LABEL = formatUSD(COMMERCE_CONFIG.freeShippingThresholdUSD);
export const STANDARD_SHIPPING_LABEL = formatUSD(COMMERCE_CONFIG.standardShippingUSD);

/** "$34" for the U.K. (whole dollars show no cents, as everywhere on the site). */
export const UK_SHIPPING_LABEL = formatUSD(INTERNATIONAL_SHIPPING_CENTS.GB / 100);

/** "$190": the U.K. product-subtotal minimum (after any discount). */
export const UK_MINIMUM_LABEL = formatUSD(UK_MIN_PRODUCT_SUBTOTAL_CENTS / 100);

/** The one short free-shipping line used in banners and summaries. */
export const FREE_SHIPPING_OFFER_TEXT = `Free shipping on U.S. orders of ${FREE_SHIPPING_THRESHOLD_LABEL}+ (domestic U.S. only)`;

/** "U.S. shipping is $11.98, and it is free for domestic U.S. orders with a merchandise subtotal of $155 or more." */
export const SHIPPING_RULE_SENTENCE = `U.S. shipping is ${STANDARD_SHIPPING_LABEL}, and it is free for domestic U.S. orders with a merchandise subtotal of ${FREE_SHIPPING_THRESHOLD_LABEL} or more.`;

/** "Shipping to the United Kingdom is $34 (flat rate). Free shipping does not apply to international orders." */
export const INTERNATIONAL_SHIPPING_SENTENCE = `Shipping to ${SHIP_TO_COUNTRY_NAMES.GB} is ${UK_SHIPPING_LABEL} (flat rate). Free shipping does not apply to international orders.`;

/** U.K. order rules, one sentence. */
export const UK_ORDER_RULES_SENTENCE = `Orders to the United Kingdom need at least ${UK_MINIMUM_LABEL} in products (after any discount) and cannot include animal-tissue products such as Zhenoluten.`;

/** Who pays import VAT on U.K. orders. */
export const UK_IMPORT_VAT_SENTENCE = "UK import VAT and any customs duties are paid by the buyer on delivery.";
