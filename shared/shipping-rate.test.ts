import { describe, expect, it } from "vitest";
import {
  COMMERCE_CONFIG,
  DEFAULT_SHIP_TO_COUNTRY,
  ANIMAL_TISSUE_PRODUCT_IDS,
  INTERNATIONAL_SHIPPING_CENTS,
  SHIP_TO_COUNTRY_CODES,
  SHIP_TO_RESTRICTED_PRODUCT_IDS,
  UK_MIN_PRODUCT_SUBTOTAL_CENTS,
} from "./commerce-config";
import {
  SHIP_COUNTRY_ERROR,
  discountedMerchandiseCents,
  shipToViolation,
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
  it("allows exactly the U.S. and the U.K. (Canada is off), defaulting to the U.S.", () => {
    expect([...SHIP_TO_COUNTRY_CODES]).toEqual(["US", "GB"]);
    expect(DEFAULT_SHIP_TO_COUNTRY).toBe("US");
    expect(SHIP_COUNTRY_ERROR).toBe("We can only ship to the U.S. and the United Kingdom.");
  });

  it("keeps the U.K. flat rate in whole cents: $34.00", () => {
    expect(INTERNATIONAL_SHIPPING_CENTS).toEqual({ GB: 3400 });
    for (const cents of Object.values(INTERNATIONAL_SHIPPING_CENTS)) expect(Number.isInteger(cents)).toBe(true);
  });

  it("parseShipToCountry: missing means U.S., US and GB pass, everything else (including CA) is null", () => {
    expect(parseShipToCountry(undefined)).toBe("US");
    expect(parseShipToCountry(null)).toBe("US");
    expect(parseShipToCountry("")).toBe("US");
    expect(parseShipToCountry("US")).toBe("US");
    expect(parseShipToCountry("GB")).toBe("GB");
    for (const bad of ["CA", "AU", "NZ", "IE", "DE", "ca", "UK", " US", "USA", 1, true, {}, ["GB"]]) {
      expect(parseShipToCountry(bad), String(bad)).toBeNull();
    }
  });

  it("U.S. keeps the standard rule: $11.98 below $155, free at or above", () => {
    expect(shippingCentsForCountry("US", 15499)).toBe(1198);
    expect(shippingCentsForCountry("US", 15500)).toBe(0);
    expect(shippingCentsForCountryUSD("US", 154.99)).toBe(1198);
    expect(shippingCentsForCountryUSD("US", 155)).toBe(0);
  });

  it("the U.K. is $34 flat at any subtotal, including far above $155 (free shipping is U.S. only)", () => {
    for (const subtotal of [0, 72, 15499, 15500, 15501, 25200, 99999]) {
      expect(shippingCentsForCountry("GB", subtotal)).toBe(3400);
    }
    expect(shippingCentsForCountryUSD("GB", 155)).toBe(3400);
    expect(shippingCentsForCountryUSD("GB", 500)).toBe(3400);
    // bad subtotals never make an international order free
    expect(shippingCentsForCountry("GB", NaN)).toBe(3400);
  });

  it("U.S. Stripe option is unchanged (no delivery estimate)", () => {
    expect(stripeShippingOptionForCountry("US", 15499)).toEqual(flatStripeShippingOption(15499));
    expect(stripeShippingOptionForCountry("US", 15500)[0].shipping_rate_data.fixed_amount.amount).toBe(0);
  });

  it("U.K. Stripe option: one fixed $34 rate with a 7 to 21 business day estimate, even at $500", () => {
    for (const merchandise of [0, 15500, 50000]) {
      expect(stripeShippingOptionForCountry("GB", merchandise)).toEqual([
        {
          shipping_rate_data: {
            type: "fixed_amount",
            fixed_amount: { amount: 3400, currency: "usd" },
            display_name: "International shipping",
            delivery_estimate: {
              minimum: { unit: "business_day", value: 7 },
              maximum: { unit: "business_day", value: 21 },
            },
          },
        },
      ]);
    }
  });
});

describe("U.K. minimum and restricted products", () => {
  const vesugen = { productId: "vesugen", name: "Vesugen" };
  const zhenoluten = { productId: "zhenoluten", name: "Zhenoluten" };

  it("the minimum is one constant: $190 (GBP 135 x 1.40, rounded up)", () => {
    expect(UK_MIN_PRODUCT_SUBTOTAL_CENTS).toBe(19000);
    expect(Number.isInteger(UK_MIN_PRODUCT_SUBTOTAL_CENTS)).toBe(true);
    // Headroom: at 1.2848 USD/GBP (2026-12-15) the minimum is about GBP 147.89, over GBP 135.
    expect(UK_MIN_PRODUCT_SUBTOTAL_CENTS / 100 / 1.2848).toBeGreaterThan(135);
    // ...and it still clears GBP 135 up to 1.40 USD/GBP.
    expect(UK_MIN_PRODUCT_SUBTOTAL_CENTS / 100 / 1.4).toBeGreaterThan(135);
  });

  it("U.K.: under the minimum is refused, at or over it passes", () => {
    expect(shipToViolation("GB", [vesugen], 18999, null)?.kind).toBe("below_minimum");
    expect(shipToViolation("GB", [vesugen], 19000, null)).toBeNull();
    expect(shipToViolation("GB", [vesugen], 25200, null)).toBeNull();
    expect(shipToViolation("GB", [vesugen], 18999, null)?.message).toBe(
      "Orders to the United Kingdom need at least $190 in products, after any discount."
    );
  });

  it("U.K.: the minimum is checked after a percent-off code, rounding the discount up", () => {
    expect(discountedMerchandiseCents(20000, 10)).toBe(18000);
    expect(discountedMerchandiseCents(20001, 10)).toBe(18000); // 2000.1 rounds up to 2001 off
    expect(discountedMerchandiseCents(20000, null)).toBe(20000);
    expect(shipToViolation("GB", [vesugen], 20000, { percentOff: 10 })?.kind).toBe("below_minimum");
    expect(shipToViolation("GB", [vesugen], 21112, { percentOff: 10 })).toBeNull();
    // a code with no percent cannot be checked, so a U.K. order with it is refused
    expect(shipToViolation("GB", [vesugen], 50000, { percentOff: null })?.kind).toBe("promo_unsupported");
  });

  it("U.K.: animal-tissue products are refused by name, alone or inside a bundle", () => {
    const v = shipToViolation("GB", [vesugen, zhenoluten], 50000, null);
    expect(v?.kind).toBe("restricted_products");
    expect(v?.message).toBe(
      "These products cannot be shipped to the United Kingdom: Zhenoluten. Remove them from your cart to continue."
    );
    const mixed = shipToViolation(
      "GB",
      [{ productId: "mixed-bundle", name: "Mixed pack", bundleContents: ["vesugen", "cerluten"] }],
      50000,
      null
    );
    expect(mixed?.kind).toBe("restricted_products");
  });

  it("the U.S. has no minimum and no restricted products", () => {
    expect(shipToViolation("US", [zhenoluten], 100, null)).toBeNull();
    expect(shipToViolation("US", [vesugen], 7200, { percentOff: null })).toBeNull();
  });

  it("restricted ids are unique and U.K.-only", () => {
    expect(new Set(ANIMAL_TISSUE_PRODUCT_IDS).size).toBe(ANIMAL_TISSUE_PRODUCT_IDS.length);
    expect(Object.keys(SHIP_TO_RESTRICTED_PRODUCT_IDS)).toEqual(["GB"]);
  });
});
