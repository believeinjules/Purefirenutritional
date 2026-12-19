// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { getProductById } from "@/data/products";
import { wishlistDisplayPrice } from "@/lib/wishlistPrice";
import { formatUSD } from "@shared/format-price";

const liveFetch = vi.fn(async (): Promise<unknown[]> => []);
vi.mock("@/lib/productsStorage", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/lib/productsStorage")>();
  return { ...orig, fetchProducts: () => liveFetch() };
});
vi.mock("@/components/Navigation", () => ({ default: () => null }));
vi.mock("@/components/Footer", () => ({ default: () => null }));

import Wishlist from "./Wishlist";
import { WishlistProvider } from "@/contexts/WishlistContext";
import { CartProvider } from "@/contexts/CartContext";

describe("wishlistDisplayPrice", () => {
  it("uses the live catalog price over the cached localStorage price", () => {
    expect(wishlistDisplayPrice({ priceUSD: 81, priceEUR: 0 }, 72)).toBe(81);
  });
  it("uses the default size's live variant price", () => {
    const p = {
      priceUSD: 72,
      priceEUR: 0,
      variants: [
        { id: "20-count", name: "20 Capsules", priceUSD: 81, priceEUR: 0 },
        { id: "60-count", name: "60 Capsules", priceUSD: 189, priceEUR: 0 },
      ],
    };
    expect(wishlistDisplayPrice(p, 72)).toBe(81);
  });
  it("falls back to the cached price when the product is not loaded", () => {
    expect(wishlistDisplayPrice(undefined, 72)).toBe(72);
  });
});

describe("Wishlist page", () => {
  beforeEach(() => {
    localStorage.clear();
    liveFetch.mockReset();
  });

  it("renders the live Firestore price instead of the stale saved price", async () => {
    const base = getProductById("cerluten")!;
    const stale = 1.23;
    localStorage.setItem("wishlist", JSON.stringify([{ id: "cerluten", name: base.name, price: stale }]));
    const livePrice = 199;
    liveFetch.mockResolvedValue([
      { ...base, priceUSD: livePrice, variants: (base.variants ?? []).map((v, i) => (i === 0 ? { ...v, priceUSD: livePrice } : v)) },
    ]);

    render(
      <CartProvider>
        <WishlistProvider>
          <Wishlist />
        </WishlistProvider>
      </CartProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("wishlist-price").textContent).toBe(formatUSD(livePrice));
    });
    expect(screen.getByTestId("wishlist-price").textContent).not.toBe(formatUSD(stale));
  });
});
