import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  SHIP_COUNTRY_ERROR,
  parseShipToCountry,
  shippingCentsForCountryUSD,
} from "../../shared/shipping-rate.js";

/**
 * POST /api/shipping/rate
 * Body: { merchandiseSubtotalUSD: number, shipCountry?: "US" | "GB" }
 * Flat customer shipping. Does not call FedEx and does not invent another rate.
 * U.S. (the default): $11.98 below the free-shipping threshold, free at or above it
 * (free shipping is domestic U.S. only). U.K.: a flat rate that is never free.
 * All numbers come from shared/commerce-config.ts.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = (req.body || {}) as { merchandiseSubtotalUSD?: unknown; shipCountry?: unknown };
  const subtotal = Number(body.merchandiseSubtotalUSD);
  if (!Number.isFinite(subtotal) || subtotal < 0) {
    return res.status(400).json({ error: "merchandise subtotal required" });
  }
  const country = parseShipToCountry(body.shipCountry);
  if (!country) {
    return res.status(400).json({ error: SHIP_COUNTRY_ERROR });
  }

  const amountCents = shippingCentsForCountryUSD(country, subtotal);
  return res.status(200).json({
    available: true,
    amountUSD: amountCents / 100,
    amountCents,
    currency: "usd",
    free: amountCents === 0,
  });
}
