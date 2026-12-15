/**
 * FedEx Rates and Transit Times quote for a US zip.
 * Origin is Germany. No street address is stored here.
 * If the FedEx account env vars are missing, this returns
 * "shipping rate unavailable" and never invents a dollar amount.
 */

import {
  DEFAULT_SHIP_TO_COUNTRY,
  FREE_SHIPPING_THRESHOLD_CENTS_CONFIG,
  INTERNATIONAL_DELIVERY_BUSINESS_DAYS,
  INTERNATIONAL_SHIPPING_CENTS,
  SHIP_TO_COUNTRY_CODES,
  SHIP_TO_RESTRICTED_PRODUCT_IDS,
  UK_MIN_PRODUCT_SUBTOTAL_CENTS,
  STANDARD_SHIPPING_CENTS_CONFIG,
  type ShipToCountryCode,
} from "./commerce-config.js";

export const FEDEX_REQUIRED_ENV = [
  "FEDEX_API_KEY",
  "FEDEX_SECRET_KEY",
  "FEDEX_ACCOUNT_NUMBER",
  "FEDEX_ORIGIN_POSTAL_CODE",
  "FEDEX_PACKAGE_WEIGHT_LB",
] as const;

export type ShippingQuote =
  | {
      available: true;
      amountUSD: number;
      amountCents: number;
      serviceName: string;
      currency: "usd";
    }
  | {
      available: false;
      message: "shipping rate unavailable";
      missing?: string[];
    };

const UNAVAILABLE = "shipping rate unavailable" as const;

export function missingFedExEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  const missing: string[] = [];
  for (const key of FEDEX_REQUIRED_ENV) {
    const value = env[key];
    if (typeof value !== "string" || value.trim() === "") missing.push(key);
  }
  if (!missing.includes("FEDEX_PACKAGE_WEIGHT_LB")) {
    const weight = Number(env.FEDEX_PACKAGE_WEIGHT_LB);
    if (!Number.isFinite(weight) || weight <= 0) missing.push("FEDEX_PACKAGE_WEIGHT_LB");
  }
  return missing;
}

/** 5-digit US zip, optional +4. Returns the 5-digit form or null. */
export function normalizeUsZip(input: string): string | null {
  const match = String(input || "").trim().match(/^(\d{5})(?:-\d{4})?$/);
  return match ? match[1] : null;
}

type RatedDetail = {
  totalNetCharge?: number;
  currency?: string;
  rateType?: string;
  shipmentRateDetail?: { totalNetCharge?: number; currency?: string };
};

type RateReplyDetail = {
  serviceName?: string;
  serviceType?: string;
  ratedShipmentDetails?: RatedDetail[];
};

/** Lowest positive USD FedEx charge. Account rates win over list rates. Never returns 0. */
export function pickFedExUsdQuote(
  body: unknown
): { amountUSD: number; serviceName: string } | null {
  const details = (body as { output?: { rateReplyDetails?: RateReplyDetail[] } } | null)
    ?.output?.rateReplyDetails;
  if (!Array.isArray(details)) return null;

  const candidates: { amount: number; service: string; account: boolean }[] = [];
  for (const detail of details) {
    const service = detail.serviceName || detail.serviceType || "FedEx";
    for (const rated of detail.ratedShipmentDetails || []) {
      const currency = String(
        rated.currency || rated.shipmentRateDetail?.currency || ""
      ).toUpperCase();
      const amount = rated.totalNetCharge ?? rated.shipmentRateDetail?.totalNetCharge;
      if (currency !== "USD") continue;
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) continue;
      candidates.push({
        amount,
        service,
        account: String(rated.rateType || "").toUpperCase() === "ACCOUNT",
      });
    }
  }
  if (candidates.length === 0) return null;
  const pool = candidates.some((c) => c.account)
    ? candidates.filter((c) => c.account)
    : candidates;
  pool.sort((a, b) => a.amount - b.amount);
  return { amountUSD: pool[0].amount, serviceName: pool[0].service };
}

export async function quoteUsZipShipping(args: {
  postalCode: string;
  units: number;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<ShippingQuote> {
  const env = args.env ?? process.env;
  const zip = normalizeUsZip(args.postalCode);
  if (!zip) {
    return { available: false, message: UNAVAILABLE, missing: ["US zip"] };
  }

  const missing = missingFedExEnv(env);
  if (missing.length > 0) {
    return { available: false, message: UNAVAILABLE, missing };
  }

  const units = Math.max(1, Math.min(99, Math.floor(Number(args.units) || 1)));
  const unitWeight = Number(env.FEDEX_PACKAGE_WEIGHT_LB);
  const weight = Math.round(unitWeight * units * 1000) / 1000;
  const base = (env.FEDEX_API_BASE || "https://apis.fedex.com").replace(/\/$/, "");
  const fetchImpl = args.fetchImpl ?? fetch;

  try {
    const tokenRes = await fetchImpl(`${base}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: String(env.FEDEX_API_KEY),
        client_secret: String(env.FEDEX_SECRET_KEY),
      }),
    });
    if (!tokenRes.ok) return { available: false, message: UNAVAILABLE };
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) return { available: false, message: UNAVAILABLE };

    const rateRes = await fetchImpl(`${base}/rate/v1/rates/quotes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${tokenJson.access_token}`,
        "X-locale": "en_US",
      },
      body: JSON.stringify({
        accountNumber: { value: env.FEDEX_ACCOUNT_NUMBER },
        requestedShipment: {
          shipper: {
            address: {
              postalCode: String(env.FEDEX_ORIGIN_POSTAL_CODE).trim(),
              countryCode: (env.FEDEX_ORIGIN_COUNTRY_CODE || "DE").trim(),
            },
          },
          recipient: {
            address: { postalCode: zip, countryCode: "US" },
          },
          pickupType: "DROPOFF_AT_FEDEX_LOCATION",
          packagingType: "YOUR_PACKAGING",
          rateRequestType: ["ACCOUNT", "LIST"],
          requestedPackageLineItems: [
            { weight: { units: "LB", value: weight } },
          ],
        },
      }),
    });
    if (!rateRes.ok) return { available: false, message: UNAVAILABLE };
    const picked = pickFedExUsdQuote(await rateRes.json());
    if (!picked) return { available: false, message: UNAVAILABLE };
    const amountUSD = Math.round(picked.amountUSD * 100) / 100;
    if (!(amountUSD > 0)) return { available: false, message: UNAVAILABLE };
    return {
      available: true,
      amountUSD,
      amountCents: Math.round(amountUSD * 100),
      serviceName: picked.serviceName,
      currency: "usd",
    };
  } catch {
    return { available: false, message: UNAVAILABLE };
  }
}

/** Stripe shipping_options entry, or undefined when there is no positive FedEx quote. */
export function stripeShippingOption(quote: ShippingQuote, postalCode: string) {
  if (!quote.available || !(quote.amountCents > 0)) return undefined;
  const zip = normalizeUsZip(postalCode) || postalCode.trim();
  return [
    {
      shipping_rate_data: {
        type: "fixed_amount" as const,
        fixed_amount: { amount: quote.amountCents, currency: "usd" as const },
        display_name: `${quote.serviceName} to ${zip}`,
      },
    },
  ];
}

/**
 * Customer shipping is a flat rate (COMMERCE_CONFIG.standardShippingUSD,
 * $11.98), free when the merchandise subtotal is AT OR ABOVE
 * COMMERCE_CONFIG.freeShippingThresholdUSD ($155).
 * The subtotal is what Stripe charges for merchandise (after bundle discounts).
 * This does not call FedEx and does not use any other rate.
 */
export const STANDARD_SHIPPING_CENTS = STANDARD_SHIPPING_CENTS_CONFIG;
export const FREE_SHIPPING_THRESHOLD_CENTS = FREE_SHIPPING_THRESHOLD_CENTS_CONFIG;

export function shippingCentsForMerchandiseCents(merchandiseCents: number): number {
  if (!Number.isFinite(merchandiseCents) || merchandiseCents < FREE_SHIPPING_THRESHOLD_CENTS) {
    return STANDARD_SHIPPING_CENTS;
  }
  return 0;
}

export function shippingCentsForMerchandiseUSD(subtotalUSD: number): number {
  if (typeof subtotalUSD !== "number" || !Number.isFinite(subtotalUSD)) {
    return STANDARD_SHIPPING_CENTS;
  }
  return shippingCentsForMerchandiseCents(Math.round(subtotalUSD * 100));
}

/** Dollars still needed for free shipping (0 when the order already qualifies). */
export function amountToFreeShippingUSD(subtotalUSD: number): number {
  const cents = Number.isFinite(subtotalUSD) ? Math.round(subtotalUSD * 100) : 0;
  return Math.max(0, FREE_SHIPPING_THRESHOLD_CENTS - cents) / 100;
}

/** Always one Stripe shipping option: the flat rate, or $0 at/above the free-shipping threshold. */
export function flatStripeShippingOption(merchandiseCents: number) {
  const amount = shippingCentsForMerchandiseCents(merchandiseCents);
  return [
    {
      shipping_rate_data: {
        type: "fixed_amount" as const,
        fixed_amount: { amount, currency: "usd" as const },
        display_name: amount === 0 ? "Free shipping" : "Shipping",
      },
    },
  ];
}

/** Shown to the shopper (400 body) when the posted ship-to country is not on the list. */
export const SHIP_COUNTRY_ERROR = "We can only ship to the U.S. and the United Kingdom.";

/**
 * Runtime check for a ship-to country from a request body.
 * Missing (undefined, null or "") means the U.S., so older clients keep working.
 * Anything else must be exactly one of SHIP_TO_COUNTRY_CODES, or this returns null.
 */
export function parseShipToCountry(input: unknown): ShipToCountryCode | null {
  if (input === undefined || input === null || input === "") return DEFAULT_SHIP_TO_COUNTRY;
  if (typeof input !== "string") return null;
  return (SHIP_TO_COUNTRY_CODES as readonly string[]).includes(input)
    ? (input as ShipToCountryCode)
    : null;
}

/**
 * Customer shipping in cents for a destination. Free shipping is domestic U.S.
 * only: the free-at-threshold rule runs ONLY when country === "US". Every other
 * country is its flat rate at any subtotal, so a large order never ships
 * internationally for free. (shippingCentsForMerchandiseCents ignores the
 * destination; never call it directly for a checkout.)
 */
export function shippingCentsForCountry(
  country: ShipToCountryCode,
  merchandiseCents: number
): number {
  if (country !== "US") return INTERNATIONAL_SHIPPING_CENTS[country];
  return shippingCentsForMerchandiseCents(merchandiseCents);
}

/** Same as shippingCentsForCountry, from a dollar subtotal (cart and checkout display). */
export function shippingCentsForCountryUSD(country: ShipToCountryCode, subtotalUSD: number): number {
  if (country !== "US") return INTERNATIONAL_SHIPPING_CENTS[country];
  return shippingCentsForMerchandiseUSD(subtotalUSD);
}

/** The single Stripe shipping option for a destination. International gets a 7–21 business day estimate. */
export function stripeShippingOptionForCountry(country: ShipToCountryCode, merchandiseCents: number) {
  if (country === "US") return flatStripeShippingOption(merchandiseCents);
  return [
    {
      shipping_rate_data: {
        type: "fixed_amount" as const,
        fixed_amount: { amount: INTERNATIONAL_SHIPPING_CENTS[country], currency: "usd" as const },
        display_name: "International shipping",
        delivery_estimate: {
          minimum: { unit: "business_day" as const, value: INTERNATIONAL_DELIVERY_BUSINESS_DAYS.min },
          maximum: { unit: "business_day" as const, value: INTERNATIONAL_DELIVERY_BUSINESS_DAYS.max },
        },
      },
    },
  ];
}

/** Whole dollars when exact ("$190"), else two decimals. */
function usdText(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

/** Shown (400 body and cart/checkout) when a U.K. order is under the minimum. */
export const UK_MINIMUM_MESSAGE = `Orders to the United Kingdom need at least ${usdText(UK_MIN_PRODUCT_SUBTOTAL_CENTS)} in products, after any discount.`;

/** Shown when a code cannot be checked against the U.K. minimum. */
export const UK_PROMO_MESSAGE =
  "This discount code cannot be used on orders to the United Kingdom. Remove it or ship to a U.S. address.";

/**
 * Merchandise cents after a percent-off code, rounding the discount UP so the
 * result is never higher than what Stripe will charge for the products.
 */
export function discountedMerchandiseCents(merchandiseCents: number, percentOff: number | null): number {
  if (!percentOff) return merchandiseCents;
  return merchandiseCents - Math.ceil((merchandiseCents * percentOff) / 100);
}

export function restrictedMessage(names: string[]): string {
  return `These products cannot be shipped to the United Kingdom: ${names.join(", ")}. Remove them from your cart to continue.`;
}

export type ShipToViolation = {
  kind: "restricted_products" | "below_minimum" | "promo_unsupported";
  message: string;
};

export type ShipToLine = { productId: string; name: string; bundleContents?: readonly string[] };

/**
 * Destination rules beyond the rate (U.K. only today), checked on the SERVER from
 * the catalog-resolved lines and merchandise total, never from client numbers.
 * Returns null when the order may ship. Order of checks: restricted products,
 * then the minimum. The minimum is checked after a percent-off code (and if a code
 * has no percent we cannot tell, so U.K. orders with it are refused).
 */
export function shipToViolation(
  country: ShipToCountryCode,
  lines: readonly ShipToLine[],
  merchandiseCents: number,
  promo: { percentOff: number | null } | null
): ShipToViolation | null {
  const restricted = SHIP_TO_RESTRICTED_PRODUCT_IDS[country];
  if (restricted && restricted.length > 0) {
    const names: string[] = [];
    for (const line of lines) {
      const ids = [line.productId, ...(line.bundleContents ?? [])];
      if (ids.some((id) => restricted.includes(id)) && !names.includes(line.name)) names.push(line.name);
    }
    if (names.length > 0) return { kind: "restricted_products", message: restrictedMessage(names) };
  }
  if (country === "GB") {
    if (promo && promo.percentOff === null) return { kind: "promo_unsupported", message: UK_PROMO_MESSAGE };
    const afterDiscount = discountedMerchandiseCents(merchandiseCents, promo?.percentOff ?? null);
    if (afterDiscount < UK_MIN_PRODUCT_SUBTOTAL_CENTS) {
      return { kind: "below_minimum", message: UK_MINIMUM_MESSAGE };
    }
  }
  return null;
}
