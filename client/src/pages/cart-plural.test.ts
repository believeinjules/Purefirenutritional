import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => fs.readFileSync(path.join(__dirname, rel), "utf8");

describe("cart bottle plural (Julia, 2026-11-28)", () => {
  it("cart subtotal says 1 bottle and 2 bottles", () => {
    const src = read("Cart.tsx");
    expect(src).toContain("const bottleCount = items.reduce");
    expect(src).toContain('{bottleCount} {bottleCount === 1 ? "bottle" : "bottles"}');
    expect(src).not.toMatch(/Subtotal \(\{items\.reduce[\s\S]*?\} bottles\)/);
  });

  it("checkout, toast, header, and Pepita cards do not hard-code an always-plural bottles count", () => {
    // These surfaces were audited: they either have no unit, already pluralize
    // (BundleSelector "1 bottle" / "2 bottles"), or only show a numeric badge.
    for (const f of [
      "../pages/Checkout.tsx",
      "../pages/CheckoutSuccess.tsx",
      "../components/Navigation.tsx",
      "../lib/cartToast.ts",
      "../components/peppy/ProductPreview.tsx",
      "../components/peppy/PepitaProductCard.tsx",
    ]) {
      expect(read(f), f).not.toMatch(/\$\{[^}]+\} bottles/);
      expect(read(f), f).not.toMatch(/\} bottles\)/);
    }
  });
});
