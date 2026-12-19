/**
 * Pure builder for the Stripe Checkout Session parameters (no Stripe / Firebase
 * imports) so line-item amounts, bundle metadata and U.S.-only free shipping are unit
 * tested exactly as the API sends them.
 */
import type { ResolvedCheckoutLine } from "../../shared/product-prices.js";
import { DEFAULT_SHIP_TO_COUNTRY, type ShipToCountryCode } from "../../shared/commerce-config.js";
import { shipToViolation } from "../../shared/shipping-rate.js";
import {
  shippingCentsForCountry,
  stripeShippingOptionForCountry,
} from "../../shared/shipping-rate.js";

/** Stripe metadata values are capped at 500 characters. */
export function meta(value: string): string {
  return value.length > 500 ? value.slice(0, 500) : value;
}

export type CheckoutSessionInput = {
  resolved: ResolvedCheckoutLine[];
  origin: string;
  customerEmail?: string;
  customerName?: string;
  userId?: string | number | null;
  postalCode?: string;
  /**
   * Ship-to country, already checked against the allowlist with parseShipToCountry
   * (api/stripe/create-checkout-session.ts). Defaults to the U.S.
   */
  shipCountry?: ShipToCountryCode;
  /**
   * A promotion code already validated server-side (api/_lib/discount.ts).
   * Stripe rejects a session that sets both `discounts` and
   * `allow_promotion_codes`, so a pre-applied code turns off the manual
   * code box; without one, shoppers can still type a code on Stripe's page.
   */
  promotion?: { id: string; code: string; percentOff?: number | null } | null;
};

export function merchandiseCentsFor(resolved: ResolvedCheckoutLine[]): number {
  return resolved.reduce((sum, item) => sum + item.unitAmountCents * item.quantity, 0);
}

/** "productId:size:kind×qty" for every bundle line (session metadata, ≤500 chars). */
export function bundleSummary(resolved: ResolvedCheckoutLine[]): string {
  return resolved
    .filter((r) => r.bundleBottles > 1)
    .map((r) => `${r.productId}:${r.size ?? "-"}:${r.bundleKind ?? r.bundleBottles}x${r.quantity}`)
    .join(",");
}

/**
 * Multi-bottle bundle pricing already includes a discount, so promotion codes are
 * never combined with it (no stacking). Used by the 400 response and the cart copy.
 */
export const BUNDLE_PROMO_NOT_STACKABLE_MESSAGE =
  "Multi-bottle bundle pricing already includes savings and cannot be combined with a promotion code. Please remove the promotion code, or remove the bundle, to continue.";

/** True when any resolved line is a multi-bottle bundle (Prime cycle bundle, pack, or mixed bundle). */
export function hasMultiBottleBundle(resolved: ResolvedCheckoutLine[]): boolean {
  return resolved.some((r) => r.bundleBottles > 1);
}

/** Thrown when a promotion code is sent for a cart that contains a multi-bottle bundle. Routes map it to HTTP 400. */
export class PromoNotStackableError extends Error {
  constructor(message: string = BUNDLE_PROMO_NOT_STACKABLE_MESSAGE) {
    super(message);
    this.name = "PromoNotStackableError";
  }
}

/** Thrown when the order breaks a destination rule (U.K. minimum, restricted products). Routes map it to HTTP 400. */
export class ShipToRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShipToRuleError";
  }
}

export function buildCheckoutSessionParams(input: CheckoutSessionInput) {
  const { resolved, origin } = input;
  const merchandiseCents = merchandiseCentsFor(resolved);
  const shipCountry = input.shipCountry ?? DEFAULT_SHIP_TO_COUNTRY;
  // Everything here comes from the catalog-resolved lines, never from the client.
  const violation = shipToViolation(
    shipCountry,
    resolved,
    merchandiseCents,
    input.promotion ? { percentOff: input.promotion.percentOff ?? null } : null
  );
  if (violation) throw new ShipToRuleError(violation.message);
  const shippingCents = shippingCentsForCountry(shipCountry, merchandiseCents);
  if (shipCountry !== "US" && shippingCents <= 0) {
    // Backstop for the Dec 2026 bug: an international order must never be $0 shipping.
    throw new Error("International shipping cannot be free");
  }
  const userId = input.userId ? String(input.userId) : "";
  // No stacking: a cart with a multi-bottle bundle never gets a promotion code, and
  // never gets Stripe's code box (a code typed there would stack on the bundle price).
  const bundleInCart = hasMultiBottleBundle(resolved);
  if (bundleInCart && input.promotion) throw new PromoNotStackableError();

  const lineItems = resolved.map((item) => ({
    price_data: {
      currency: "usd" as const,
      product_data: {
        name: item.name,
        description: item.description || undefined,
        images: item.image
          ? [
              item.image.startsWith("http")
                ? item.image
                : `${origin}${item.image.startsWith("/") ? "" : "/"}${item.image}`,
            ]
          : [],
        // Read back by the webhook so order records carry bundle details.
        metadata: {
          product_id: item.productId,
          size: item.size ?? "",
          variant_id: item.variantId ?? "",
          bundle_bottles: String(item.bundleBottles),
          bundle_kind: item.bundleKind ?? "",
          single_bottle_cents: String(item.singleBottleCents),
          discount_per_bottle_cents: String(item.discountPerBottleCents),
          // Mixed bundles: the bottles inside, e.g. "prime-peptide-brain+prime-peptide-omega".
          bundle_contents: (item.bundleContents ?? []).join("+"),
        },
      },
      unit_amount: item.unitAmountCents,
    },
    quantity: item.quantity,
  }));

  const params = {
    payment_method_types: ["card" as const],
    line_items: lineItems,
    mode: "payment" as const,
    automatic_tax: { enabled: true },
    success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/cart`,
    customer_email: input.customerEmail || undefined,
    client_reference_id: userId ? meta(userId).slice(0, 200) : undefined,
    metadata: {
      user_id: meta(userId),
      customer_email: meta(input.customerEmail || ""),
      customer_name: meta(input.customerName || ""),
      product_ids: meta(resolved.map((r) => r.productId).join(",")),
      bundles: meta(bundleSummary(resolved)),
      ship_to_zip: meta(input.postalCode || ""),
      merchandise_subtotal: (merchandiseCents / 100).toFixed(2),
      shipping_quote: (shippingCents / 100).toFixed(2),
      ship_country: shipCountry,
      promo_code: meta(input.promotion?.code || ""),
      promo_percent_off:
        typeof input.promotion?.percentOff === "number" ? String(input.promotion.percentOff) : "",
    },
    // Exactly one of these two (Stripe: "You may only specify one of these parameters").
    // U.K. orders get no code box: a code typed on Stripe's page could drop the
    // product total under the U.K. minimum after we checked it. A code applied on
    // /checkout is pre-applied (and checked above) for every country.
    ...(input.promotion
      ? { discounts: [{ promotion_code: input.promotion.id }] }
      : bundleInCart
        ? {}
        : shipCountry === "US"
        ? { allow_promotion_codes: true as const }
        : {}),
    // The shopper picks the country on /checkout; Stripe's page is locked to it so
    // the address can't be for a country other than the one the rate was set for.
    shipping_address_collection: {
      allowed_countries: [shipCountry],
    },
    // U.S.: free shipping (domestic only) uses the merchandise subtotal BEFORE any
    // promotion code (Stripe discounts only reduce line items, never this fixed
    // shipping rate). U.K.: flat rate, never free.
    shipping_options: stripeShippingOptionForCountry(shipCountry, merchandiseCents),
  };

  return { params, merchandiseCents, shippingCents };
}
