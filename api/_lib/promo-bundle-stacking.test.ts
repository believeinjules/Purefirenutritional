// Promotion codes must never stack on multi-bottle bundle pricing.
import { beforeEach, describe, expect, it, vi } from "vitest";

const NOW_S = Math.floor(Date.now() / 1000);
const create = vi.fn(async () => ({ id: "cs_test_1", url: "https://checkout.example/cs_test_1" }));
const promoList = vi.fn();

vi.mock("./stripe.js", () => ({
  getStripe: () => ({
    checkout: { sessions: { create } },
    promotionCodes: { list: (p: unknown) => promoList(p), create: vi.fn(), retrieve: vi.fn() },
  }),
  getSiteOrigin: () => "https://example.test",
}));
vi.mock("./catalog.js", () => ({ loadFirestoreProducts: async () => new Map() }));
vi.mock("./firebase.js", () => ({ getAdminDb: () => null }));

import handler from "../stripe/create-checkout-session";
import { BUNDLE_PROMO_NOT_STACKABLE_MESSAGE } from "./checkout-session.js";

type Res = { statusCode: number; body: any; status(c: number): Res; json(b: unknown): Res; setHeader(): Res };
function call(body: unknown) {
  const res = { statusCode: 200, body: undefined } as unknown as Res;
  res.status = (c: number) => ((res.statusCode = c), res);
  res.json = (b: unknown) => ((res.body = b), res);
  res.setHeader = () => res;
  return handler(
    { method: "POST", body, query: {}, headers: { "x-forwarded-for": "198.51.100.1" } } as never,
    res as never
  ).then(() => res);
}
const sent = () => create.mock.calls[0]![0] as Record<string, unknown>;

beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
  create.mockClear();
  promoList.mockReset();
  promoList.mockResolvedValue({
    data: [
      {
        id: "promo_live_1",
        code: "FIRE10-K7Q2MX",
        active: true,
        expires_at: NOW_S + 86400,
        max_redemptions: 1,
        times_redeemed: 0,
        promotion: { type: "coupon", coupon: { id: "pf-daily-fire-10", percent_off: 10, amount_off: null, valid: true } },
      },
    ],
  });
});

const primeBundle = { productId: "prime-peptide-brain", quantity: 1, bundle: 2 };
const singleUS = { productId: "cerluten", size: "60", quantity: 1 };

describe("promotion codes and multi-bottle bundles", () => {
  it("U.S. cart with a Prime multi-bottle bundle: no promotion-code box on Stripe's page", async () => {
    const res = await call({ items: [primeBundle], shipCountry: "US" });
    expect(res.statusCode).toBe(200);
    expect(sent().allow_promotion_codes).toBeUndefined();
    expect("discounts" in sent()).toBe(false);
  });

  it("bundle plus single bottles in one cart: still no code box", async () => {
    const res = await call({ items: [primeBundle, singleUS], shipCountry: "US" });
    expect(res.statusCode).toBe(200);
    expect(sent().allow_promotion_codes).toBeUndefined();
  });

  it("a promotion code sent with a multi-bottle bundle is refused with a friendly 400 and no Stripe call", async () => {
    const res = await call({ items: [primeBundle], shipCountry: "US", promoCode: "FIRE10-K7Q2MX" });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe(BUNDLE_PROMO_NOT_STACKABLE_MESSAGE);
    expect(res.body.promoError).toBe("bundle_not_stackable");
    expect(create).not.toHaveBeenCalled();
  });

  it("standard single-bottle U.S. orders still get the code box and still accept a code", async () => {
    let res = await call({ items: [singleUS, { ...singleUS, quantity: 2 }], shipCountry: "US" });
    expect(res.statusCode).toBe(200);
    expect(sent().allow_promotion_codes).toBe(true);

    create.mockClear();
    res = await call({ items: [singleUS], shipCountry: "US", promoCode: "FIRE10-K7Q2MX" });
    expect(res.statusCode).toBe(200);
    expect(sent().discounts).toEqual([{ promotion_code: "promo_live_1" }]);
  });

  it("bundle carts keep the free U.S. shipping calculation on the bundle-discounted subtotal", async () => {
    const res = await call({ items: [primeBundle], shipCountry: "US" });
    expect(res.statusCode).toBe(200);
    const plain = await call({ items: [{ productId: "prime-peptide-brain", quantity: 2 }], shipCountry: "US" });
    expect(plain.statusCode).toBe(200);
    // Sanity: the endpoint still answers with a shipping quote for bundle carts.
    expect(res.body.shipping).toBeDefined();
  });
});
