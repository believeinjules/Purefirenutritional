import { describe, expect, it } from "vitest";
import {
  COMMERCE_CONFIG,
  DEFAULT_SHIP_TO_COUNTRY,
  INTERNATIONAL_SHIPPING_CENTS,
  SHIP_TO_COUNTRY_CODES,
} from "./commerce-config";
import {
  amountToFreeShippingUSD,
  FREE_SHIPPING_THRESHOLD_CENTS,
  STANDARD_SHIPPING_CENTS,
  flatStripeShippingOption,
  missingFedExEnv,
  normalizeUsZip,
  parseShipToCountry,
  pickFedExUsdQuote,
  quoteUsZipShipping,
  shippingCentsForCountry,
  shippingCentsForCountryUSD,
  shippingCentsForMerchandiseCents,
  shippingCentsForMerchandiseUSD,
  stripeShippingOptionForCountry,
} from "./shipping-rate";

describe("FedEx zip quote", () => {
  it("does not invent a rate when credentials are missing", async () => {
    const quote = await quoteUsZipShipping({
      postalCode: "10001",
      units: 2,
      env: {},
      fetchImpl: (() => {
        throw new Error("should not call FedEx");
      }) as unknown as typeof fetch,
    });
    expect(quote.available).toBe(false);
    if (!quote.available) {
      expect(quote.message).toBe("shipping rate unavailable");
      expect(quote.missing).toEqual([
        "FEDEX_API_KEY",
        "FEDEX_SECRET_KEY",
        "FEDEX_ACCOUNT_NUMBER",
        "FEDEX_ORIGIN_POSTAL_CODE",
        "FEDEX_PACKAGE_WEIGHT_LB",
      ]);
      expect("amountUSD" in quote).toBe(false);
    }
  });

  it("rejects a non-US zip without calling FedEx", async () => {
    const quote = await quoteUsZipShipping({
      postalCode: "10115",
      units: 1,
      env: {
        FEDEX_API_KEY: "present",
        FEDEX_SECRET_KEY: "present",
        FEDEX_ACCOUNT_NUMBER: "present",
        FEDEX_ORIGIN_POSTAL_CODE: "10115",
        FEDEX_PACKAGE_WEIGHT_LB: "0.5",
      },
      fetchImpl: (() => {
        throw new Error("should not call FedEx");
      }) as unknown as typeof fetch,
    });
    expect(quote.available).toBe(false);
  });

  it("picks the lowest positive USD account rate and ignores zero and EUR", () => {
    const picked = pickFedExUsdQuote({
      output: {
        rateReplyDetails: [
          {
            serviceName: "FedEx International Priority",
            ratedShipmentDetails: [
              { rateType: "ACCOUNT", currency: "EUR", totalNetCharge: 10 },
              { rateType: "ACCOUNT", currency: "USD", totalNetCharge: 0 },
              { rateType: "LIST", currency: "USD", totalNetCharge: 40 },
              { rateType: "ACCOUNT", currency: "USD", totalNetCharge: 55.5 },
            ],
          },
          {
            serviceName: "FedEx International Economy",
            ratedShipmentDetails: [
              { rateType: "ACCOUNT", currency: "USD", totalNetCharge: 48.2 },
            ],
          },
        ],
      },
    });
    expect(picked).toEqual({ amountUSD: 48.2, serviceName: "FedEx International Economy" });
  });

  it("returns null when FedEx has no positive USD charge", () => {
    expect(pickFedExUsdQuote({ output: { rateReplyDetails: [] } })).toBeNull();
  });

  it("normalizes US zips", () => {
    expect(normalizeUsZip("10001-1234")).toBe("10001");
    expect(normalizeUsZip("ABCDE")).toBeNull();
    expect(missingFedExEnv({ FEDEX_PACKAGE_WEIGHT_LB: "0" })).toContain(
      "FEDEX_PACKAGE_WEIGHT_LB"
    );
  });
});

describe("flat customer shipping", () => {
  it("is driven by COMMERCE_CONFIG ($11.98, free at $155)", () => {
    expect(COMMERCE_CONFIG.standardShippingUSD).toBe(11.98);
    expect(COMMERCE_CONFIG.freeShippingThresholdUSD).toBe(155);
    expect(STANDARD_SHIPPING_CENTS).toBe(1198);
    expect(FREE_SHIPPING_THRESHOLD_CENTS).toBe(15500);
  });

  it("charges $11.98 below $155.00 and is free at or above it", () => {
    expect(shippingCentsForMerchandiseCents(0)).toBe(1198);
    expect(shippingCentsForMerchandiseCents(15499)).toBe(1198);
    expect(shippingCentsForMerchandiseCents(15500)).toBe(0);
    expect(shippingCentsForMerchandiseCents(15501)).toBe(0);
    expect(shippingCentsForMerchandiseUSD(154.99)).toBe(1198);
    expect(shippingCentsForMerchandiseUSD(155)).toBe(0);
    expect(shippingCentsForMerchandiseUSD(249)).toBe(0);
    // float-safe: 0.1 + 0.2 style sums still round to cents
    expect(shippingCentsForMerchandiseUSD(82.99 + 72.01)).toBe(0);
  });

  it("never treats bad input as free", () => {
    expect(shippingCentsForMerchandiseCents(NaN)).toBe(1198);
    expect(shippingCentsForMerchandiseUSD(Number.POSITIVE_INFINITY)).toBe(1198);
    expect(shippingCentsForMerchandiseUSD("200" as unknown as number)).toBe(1198);
  });

  it("reports how much is left for free shipping", () => {
    expect(amountToFreeShippingUSD(0)).toBe(155);
    expect(amountToFreeShippingUSD(114.98)).toBe(40.02);
    expect(amountToFreeShippingUSD(155)).toBe(0);
    expect(amountToFreeShippingUSD(400)).toBe(0);
  });

  it("sends one Stripe shipping option of $11.98 or $0", () => {
    expect(flatStripeShippingOption(15499)).toEqual([
      {
        shipping_rate_data: {
          type: "fixed_amount",
          fixed_amount: { amount: 1198, currency: "usd" },
          display_name: "Shipping",
        },
      },
    ]);
    const free = flatStripeShippingOption(15500);
    expect(free).toHaveLength(1);
    expect(free[0].shipping_rate_data.fixed_amount.amount).toBe(0);
    expect(free[0].shipping_rate_data.display_name).toBe("Free shipping");
  });
});

describe("ship-to countries and international shipping", () => {
  it("allows exactly the U.S., Canada and the U.K., defaulting to the U.S.", () => {
    expect([...SHIP_TO_COUNTRY_CODES]).toEqual(["US", "CA", "GB"]);
    expect(DEFAULT_SHIP_TO_COUNTRY).toBe("US");
  });

  it("keeps the international flat rates in whole cents: Canada $28.00, U.K. $34.00", () => {
    expect(INTERNATIONAL_SHIPPING_CENTS).toEqual({ CA: 2800, GB: 3400 });
    for (const cents of Object.values(INTERNATIONAL_SHIPPING_CENTS)) expect(Number.isInteger(cents)).toBe(true);
  });

  it("parseShipToCountry: missing means U.S., an allowed code passes, everything else is null", () => {
    expect(parseShipToCountry(undefined)).toBe("US");
    expect(parseShipToCountry(null)).toBe("US");
    expect(parseShipToCountry("")).toBe("US");
    expect(parseShipToCountry("US")).toBe("US");
    expect(parseShipToCountry("CA")).toBe("CA");
    expect(parseShipToCountry("GB")).toBe("GB");
    for (const bad of ["AU", "NZ", "IE", "DE", "ca", "UK", " US", "USA", 1, true, {}, ["CA"]]) {
      expect(parseShipToCountry(bad), String(bad)).toBeNull();
    }
  });

  it("U.S. keeps the standard rule: $11.98 below $155, free at or above", () => {
    expect(shippingCentsForCountry("US", 15499)).toBe(1198);
    expect(shippingCentsForCountry("US", 15500)).toBe(0);
    expect(shippingCentsForCountryUSD("US", 154.99)).toBe(1198);
    expect(shippingCentsForCountryUSD("US", 155)).toBe(0);
  });

  it("Canada and the U.K. are flat at any subtotal, including far above $155", () => {
    for (const subtotal of [0, 72, 15499, 15500, 99999]) {
      expect(shippingCentsForCountry("CA", subtotal)).toBe(2800);
      expect(shippingCentsForCountry("GB", subtotal)).toBe(3400);
    }
    expect(shippingCentsForCountryUSD("CA", 500)).toBe(2800);
    expect(shippingCentsForCountryUSD("GB", 500)).toBe(3400);
    // bad subtotals never make an international order free
    expect(shippingCentsForCountry("CA", NaN)).toBe(2800);
  });

  it("U.S. Stripe option is unchanged (no delivery estimate)", () => {
    expect(stripeShippingOptionForCountry("US", 15499)).toEqual(flatStripeShippingOption(15499));
    expect(stripeShippingOptionForCountry("US", 15500)[0].shipping_rate_data.fixed_amount.amount).toBe(0);
  });

  it("international Stripe option: one fixed-amount rate with a 7 to 21 business day estimate", () => {
    expect(stripeShippingOptionForCountry("CA", 99999)).toEqual([
      {
        shipping_rate_data: {
          type: "fixed_amount",
          fixed_amount: { amount: 2800, currency: "usd" },
          display_name: "International shipping",
          delivery_estimate: {
            minimum: { unit: "business_day", value: 7 },
            maximum: { unit: "business_day", value: 21 },
          },
        },
      },
    ]);
    const gb = stripeShippingOptionForCountry("GB", 0);
    expect(gb).toHaveLength(1);
    expect(gb[0].shipping_rate_data.fixed_amount.amount).toBe(3400);
  });
});
