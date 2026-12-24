// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CompareProvider, useCompare } from "@/contexts/CompareContext";
import { CartProvider, useCart } from "@/contexts/CartContext";
import CompareTray from "./CompareTray";
import CompareWithPepita from "./CompareWithPepita";

vi.mock("@/lib/productsStorage", () => ({
  fetchProducts: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/cartToast", () => ({
  toastAddedToCart: vi.fn(),
}));

function Harness() {
  const { setSelection, addProduct, openCompare } = useCompare();
  const { items: cartItems } = useCart();
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          setSelection([
            { productId: "cerluten" },
            { productId: "pinealon" },
            { productId: "revilab-ml-03" },
          ]);
        }}
      >
        Select Brain Trio
      </button>
      <button type="button" onClick={() => addProduct("calsil-t")}>
        Try Add Hidden
      </button>
      <button type="button" onClick={() => openCompare("test")}>
        Open Compare
      </button>
      <span data-testid="cart-count">{cartItems.reduce((s, i) => s + i.quantity, 0)}</span>
      <CompareTray />
      <CompareWithPepita />
    </div>
  );
}

describe("CompareContext + CompareTray + CompareWithPepita UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("persists 3-product selection, ignores hidden products, renders deterministic table, toggles differences only, and adds to cart", () => {
    render(
      <CartProvider>
        <CompareProvider>
          <Harness />
        </CompareProvider>
      </CartProvider>
    );

    // Tray stays hidden until 1+ product is selected
    expect(screen.queryByTestId("compare-tray")).toBeNull();

    // Hidden product is rejected
    fireEvent.click(screen.getByText("Try Add Hidden"));
    expect(screen.queryByTestId("compare-tray")).toBeNull();

    // Select Cerluten + Pinealon + Revilab ML 03
    fireEvent.click(screen.getByText("Select Brain Trio"));
    expect(screen.getByTestId("compare-tray")).toBeTruthy();
    expect(window.localStorage.getItem("pf-compare-selection-v1")).toContain("cerluten");
    expect(window.localStorage.getItem("pf-compare-selection-v1")).toContain("pinealon");
    expect(window.localStorage.getItem("pf-compare-selection-v1")).toContain("revilab-ml-03");

    // Open Compare with Pepita dialog
    fireEvent.click(screen.getByTestId("compare-tray-open"));
    expect(screen.getByTestId("compare-with-pepita-dialog")).toBeTruthy();
    expect(screen.getByTestId("compare-col-cerluten")).toBeTruthy();
    expect(screen.getByTestId("compare-col-pinealon")).toBeTruthy();
    expect(screen.getByTestId("compare-col-revilab-ml-03")).toBeTruthy();

    // Neutral Potential formulation overlap callout
    const callout = screen.getByTestId("compare-overlap-callout");
    expect(callout.textContent).toContain("Potential formulation overlap");
    expect(callout.textContent).toContain(
      "Shared biological focus, but not confirmed ingredient equivalence."
    );

    // Show differences only toggle hides identical rows (authenticity) while keeping differing rows (family)
    expect(screen.getByTestId("compare-row-authenticity")).toBeTruthy();
    fireEvent.click(screen.getByTestId("compare-differences-toggle"));
    expect(screen.queryByTestId("compare-row-authenticity")).toBeNull();
    expect(screen.getByTestId("compare-row-family")).toBeTruthy();

    // Add to Cart inside CompareWithPepita increments CartContext
    expect(screen.getByTestId("cart-count").textContent).toBe("0");
    fireEvent.click(screen.getByTestId("compare-add-to-cart-cerluten"));
    expect(screen.getByTestId("cart-count").textContent).toBe("1");
  });
});
