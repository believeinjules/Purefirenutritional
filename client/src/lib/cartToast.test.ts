import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => fs.readFileSync(path.join(__dirname, rel), "utf8");

describe("add-to-cart confirmation toast", () => {
  it("uses a shared top-center aria-live toast with a View cart action", () => {
    const helper = read("cartToast.ts");
    expect(helper).toContain('position: "top-center"');
    expect(helper).toContain("View cart");
    expect(helper).toContain('navigate("/cart")');
  });

  it("sonner colour vars use hsl() so the toast is visible", () => {
    const sonner = read("../components/ui/sonner.tsx");
    expect(sonner).toContain('"hsl(var(--popover))"');
    expect(sonner).toContain('"hsl(var(--popover-foreground))"');
    expect(sonner).toContain('"hsl(var(--border))"');
    expect(sonner).not.toMatch(/"--normal-bg": "var\(--popover\)"/);
  });

  it("every add-to-cart entry point goes through toastAddedToCart, not a raw success toast", () => {
    const files = [
      "../components/QuickAddToCart.tsx",
      "../pages/ProductDetail.tsx",
      "../pages/Wishlist.tsx",
      "../components/FrequentlyBoughtTogether.tsx",
      "../components/peppy/ProductPreview.tsx",
      "../components/peppy/PepitaProductCard.tsx",
    ];
    for (const f of files) {
      const src = read(f);
      expect(src, f).toContain("toastAddedToCart(");
    }
    // Remaining raw success toasts in these files are for other actions (wishlist, errors), not add-to-cart.
    const pdp = read("../pages/ProductDetail.tsx");
    expect(pdp).not.toMatch(/toast\.success\([^)]*added to cart/i);
    const quick = read("../components/QuickAddToCart.tsx");
    expect(quick).not.toContain("toast.success");
  });
});
