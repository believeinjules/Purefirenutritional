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
  // Vesugen is a synthetic Cytogen (not animal tissue), so it can go to the UK.
  const vesugen20 = { productId: "vesugen", size: "20", quantity: 1 }; // $72
  const vesugen60 = { productId: "vesugen", size: "60", quantity: 1 }; // $180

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

  it("United Kingdom: flat $34.00, locked to GB, 7 to 21 business day estimate", async () => {
    const res = await call({ items: [vesugen60, vesugen60], shipCountry: "GB" });
    expect(res.statusCode).toBe(200);
    const params = sent();
    expect(params.shipping_address_collection.allowed_countries).toEqual(["GB"]);
    expect(params.shipping_options).toHaveLength(1);
    const option = params.shipping_options[0].shipping_rate_data;
    expect(option.fixed_amount).toEqual({ amount: 3400, currency: "usd" });
    expect(option.delivery_estimate).toEqual({
      minimum: { unit: "business_day", value: 7 },
      maximum: { unit: "business_day", value: 21 },
    });
    expect(params.metadata.ship_country).toBe("GB");
    expect(params.metadata.shipping_quote).toBe("34.00");
    expect(res.body.shipping.amountCents).toBe(3400);
  });

  // The Dec 8, 2026 bug: the $155 free-shipping rule ignored the country, so a UK order
  // over $155 got a $0 rate. Free shipping is domestic U.S. only.
  it("a UK order over $155 is charged the UK rate ($34), never $0", async () => {
    for (const items of [[vesugen60, vesugen20], [vesugen60, vesugen60], [vesugen60, vesugen60, vesugen60]]) {
      create.mockClear();
      const res = await call({ items, shipCountry: "GB" });
      expect(res.statusCode).toBe(200);
      const merchandise = (sent().line_items as any[]).reduce(
        (sum, l) => sum + l.price_data.unit_amount * l.quantity,
        0
      );
      expect(merchandise).toBeGreaterThan(15500);
      const option = sent().shipping_options[0].shipping_rate_data;
      expect(option.fixed_amount.amount).toBe(3400);
      expect(option.display_name).toBe("International shipping");
      expect(res.body.shipping).toMatchObject({ amountCents: 3400, free: false });
    }
  });

  it("ignores any shipping amount the client sends", async () => {
    const res = await call({
      items: [vesugen60, vesugen60],
      shipCountry: "GB",
      shippingCents: 0,
      shipping: { amountCents: 0, free: true },
      freeShipping: true,
    });
    expect(res.statusCode).toBe(200);
    expect(sent().shipping_options[0].shipping_rate_data.fixed_amount.amount).toBe(3400);
  });

  it("UK orders get no promotion-code box on Stripe's page (it could drop them under the minimum)", async () => {
    await call({ items: [vesugen60, vesugen60], shipCountry: "GB" });
    expect(sent().allow_promotion_codes).toBeUndefined();
    create.mockClear();
    await call({ items: [vesugen60, vesugen60], shipCountry: "US" });
    expect(sent().allow_promotion_codes).toBe(true);
  });

  it("UK minimum: $180 of products is refused with a clear 400 and no Stripe call", async () => {
    const res = await call({ items: [vesugen60], shipCountry: "GB" });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      error: "Orders to the United Kingdom need at least $190 in products, after any discount.",
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("UK minimum: $190 or more of products is accepted", async () => {
    const res = await call({ items: [vesugen60, vesugen20], shipCountry: "GB" }); // $252
    expect(res.statusCode).toBe(200);
  });

  it("the same $180 order still ships free to the U.S.", async () => {
    const res = await call({ items: [vesugen60], shipCountry: "US" });
    expect(res.statusCode).toBe(200);
    expect(sent().shipping_options[0].shipping_rate_data.fixed_amount.amount).toBe(0);
  });

  it("UK orders cannot include animal-tissue products (Zhenoluten), even above the minimum", async () => {
    const res = await call({
      items: [{ productId: "zhenoluten", size: "60", quantity: 2 }, vesugen60],
      shipCountry: "GB",
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe(
      "These products cannot be shipped to the United Kingdom: Zhenoluten (60 Capsules). Remove them from your cart to continue."
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("the same animal-tissue product ships to the U.S.", async () => {
    const res = await call({ items: [{ productId: "zhenoluten", size: "60", quantity: 1 }], shipCountry: "US" });
    expect(res.statusCode).toBe(200);
  });

  it.each(["CA", "AU", "NZ", "IE", "DE", "us", "US ", "XX", 5, false, {}, ["GB"]])(
    "rejects %p with 400 and the usual error shape, and never calls Stripe",
    async (bad) => {
      const res = await call({ items: [vesugen20], shipCountry: bad });
      expect(res.statusCode).toBe(400);
      expect(res.body).toEqual({ error: "We can only ship to the U.S. and the United Kingdom." });
      expect(create).not.toHaveBeenCalled();
    }
  );
});
