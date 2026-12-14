/** Shopper-facing shipping copy, built from shared/commerce-config.ts (never hard-coded). */
import {
  COMMERCE_CONFIG,
  INTERNATIONAL_SHIPPING_CENTS,
  SHIP_TO_COUNTRY_NAMES,
} from "@shared/commerce-config";

import { formatUSD } from "@shared/format-price";

export { formatUSD };

export const FREE_SHIPPING_THRESHOLD_LABEL = formatUSD(COMMERCE_CONFIG.freeShippingThresholdUSD);
export const STANDARD_SHIPPING_LABEL = formatUSD(COMMERCE_CONFIG.standardShippingUSD);

/** "$28" for Canada, "$34" for the U.K. (whole dollars show no cents, as everywhere on the site). */
export const CANADA_SHIPPING_LABEL = formatUSD(INTERNATIONAL_SHIPPING_CENTS.CA / 100);
export const UK_SHIPPING_LABEL = formatUSD(INTERNATIONAL_SHIPPING_CENTS.GB / 100);

/** "U.S. shipping is $11.98, and it is free when the merchandise subtotal is $155 or more." */
export const SHIPPING_RULE_SENTENCE = `U.S. shipping is ${STANDARD_SHIPPING_LABEL}, and it is free when the merchandise subtotal is ${FREE_SHIPPING_THRESHOLD_LABEL} or more.`;

/** "Shipping to Canada is $28 and to the United Kingdom is $34. ..." */
export const INTERNATIONAL_SHIPPING_SENTENCE = `Shipping to ${SHIP_TO_COUNTRY_NAMES.CA} is ${CANADA_SHIPPING_LABEL} and to ${SHIP_TO_COUNTRY_NAMES.GB} is ${UK_SHIPPING_LABEL}. These are flat rates, and free shipping does not apply to them.`;
