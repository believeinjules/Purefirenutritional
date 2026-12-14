// Lives in api/_lib/ (not api/stripe/): every non-underscore file under api/ becomes a Vercel function.
import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn(async () => ({ id: "cs_test_1", url: "https://checkout.example/cs_test_1" }));
const firestoreProducts = new Map();

vi.mock("./stripe.js", () => ({
  getStripe: () => ({ checkout: { sessions: { create } } }),
  getSiteOrigin: () => "https://example.test",
}));
vi.mock("./catalog.js", () => ({ loadFirestoreProducts: async () => firestoreProducts }));

import handler from "../stripe/create-checkout-session";

function call(body: unknown) {
  const res: { statusCode?: number; body?: any; status: (c: number) => any; json: (b: unknown) => any; setHeader: () => void } = {
    status(c: number) {
      this.statusCode = c;
      return this;
    },
    json(b: unknown) {
      this.body = b;
      return this;
    },
    setHeader() {},
  };
  return handler({ method: "POST", body, headers: {} } as any, res as any).then(() => res);
}

describe("POST /api/stripe/create-checkout-session — storefront packs", () => {
  beforeEach(() => {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    create.mockClear();
    firestoreProducts.clear();
  });

  it("rejects Khavinson 3 × 60 and 2 × 60 packs with 400 (deals are Prime Peptide only)", async () => {
    for (const bundle of ["3x60", "2x60"]) {
      const res = await call({ items: [{ productId: "cerluten", size: "60", quantity: 1, bundle }] });
      expect(res.statusCode).toBe(400);
    }
    expect(create).not.toHaveBeenCalled();
  });

  it("still charges a Khavinson 60-cap single bottle at $180", async () => {
    const res = await call({ items: [{ productId: "cerluten", size: "60", quantity: 1 }] });
    expect(res.statusCode).toBe(200);
    expect((create.mock.calls[0] as any)[0].line_items[0].price_data.unit_amount).toBe(18000);
  });

  it("rejects the retired 60 + 20 pack with 400", async () => {
    const res = await call({ items: [{ productId: "cerluten", size: "60", quantity: 1, bundle: "60+20" }] });
    expect(res.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects a 3 × 20 pack on a 20/60 product with 400", async () => {
    const res = await call({ items: [{ productId: "gotratix", size: "20", quantity: 1, bundle: 3 }] });
    expect(res.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects 3 × 60 when the selected size is 20", async () => {
    const res = await call({ items: [{ productId: "cerluten", size: "20", quantity: 1, bundle: "3x60" }] });
    expect(res.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("still accepts a Prime Peptide 2-bottle cycle bundle (legacy)", async () => {
    const res = await call({ items: [{ productId: "prime-peptide-brain", quantity: 1, bundle: 2 }] });
    expect(res.statusCode).toBe(200);
    // $324 × 0.956 = $309.74 → $309
    expect((create.mock.calls[0] as any)[0].line_items[0].price_data.unit_amount).toBe(30900);
  });
});

describe("POST /api/stripe/create-checkout-session — ship-to country", () => {
  const twenty = { productId: "cerluten", size: "20", quantity: 1 }; // $72, under the U.S. free-shipping threshold
  const sixty = { productId: "cerluten", size: "60", quantity: 1 }; // $180, over it

  beforeEach(() => {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    create.mockClear();
    firestoreProducts.clear();
  });

  const sent = () => (create.mock.calls[0] as any)[0];

  it("defaults to the U.S. when shipCountry is missing: $11.98 under $155, locked to US", async () => {
    const res = await call({ items: [twenty] });
    expect(res.statusCode).toBe(200);
    const params = sent();
    expect(params.shipping_address_collection.allowed_countries).toEqual(["US"]);
    expect(params.shipping_options).toHaveLength(1);
    expect(params.shipping_options[0].shipping_rate_data.fixed_amount.amount).toBe(1198);
    expect(params.metadata.ship_country).toBe("US");
    expect(res.body.shipping.amountCents).toBe(1198);
  });

  it("treats an empty shipCountry like a missing one (U.S.)", async () => {
    const res = await call({ items: [twenty], shipCountry: "" });
    expect(res.statusCode).toBe(200);
    expect(sent().shipping_address_collection.allowed_countries).toEqual(["US"]);
  });

  it("U.S. over the threshold: free shipping, no international estimate", async () => {
    const res = await call({ items: [sixty], shipCountry: "US" });
    expect(res.statusCode).toBe(200);
    const option = sent().shipping_options[0].shipping_rate_data;
    expect(option.fixed_amount.amount).toBe(0);
    expect(option.display_name).toBe("Free shipping");
    expect(res.body.shipping.free).toBe(true);
  });

  it("Canada: flat $28.00, locked to CA, 7 to 21 business day estimate", async () => {
    const res = await call({ items: [twenty], shipCountry: "CA" });
    expect(res.statusCode).toBe(200);
    const params = sent();
    expect(params.shipping_address_collection.allowed_countries).toEqual(["CA"]);
    expect(params.shipping_options).toHaveLength(1);
    const option = params.shipping_options[0].shipping_rate_data;
    expect(option.fixed_amount).toEqual({ amount: 2800, currency: "usd" });
    expect(option.delivery_estimate).toEqual({
      minimum: { unit: "business_day", value: 7 },
      maximum: { unit: "business_day", value: 21 },
    });
    expect(params.metadata.ship_country).toBe("CA");
    expect(params.metadata.shipping_quote).toBe("28.00");
    expect(res.body.shipping.amountCents).toBe(2800);
  });

  it("United Kingdom: flat $34.00, locked to GB", async () => {
    const res = await call({ items: [twenty], shipCountry: "GB" });
    expect(res.statusCode).toBe(200);
    const params = sent();
    expect(params.shipping_address_collection.allowed_countries).toEqual(["GB"]);
    expect(params.shipping_options[0].shipping_rate_data.fixed_amount.amount).toBe(3400);
    expect(params.metadata.ship_country).toBe("GB");
  });

  it("international orders are never free, even far above the U.S. threshold", async () => {
    for (const [country, cents] of [["CA", 2800], ["GB", 3400]] as const) {
      create.mockClear();
      const res = await call({ items: [sixty, sixty, sixty], shipCountry: country });
      expect(res.statusCode).toBe(200);
      expect(sent().shipping_options[0].shipping_rate_data.fixed_amount.amount).toBe(cents);
      expect(res.body.shipping.free).toBe(false);
    }
  });

  it.each(["AU", "NZ", "IE", "DE", "us", "US ", "XX", 5, false, {}, ["CA"]])(
    "rejects %p with 400 and the usual error shape, and never calls Stripe",
    async (bad) => {
      const res = await call({ items: [twenty], shipCountry: bad });
      expect(res.statusCode).toBe(400);
      expect(res.body).toEqual({ error: "We can only ship to the U.S., Canada and the United Kingdom." });
      expect(create).not.toHaveBeenCalled();
    }
  );
});
