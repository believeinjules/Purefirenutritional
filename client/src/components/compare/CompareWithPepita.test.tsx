// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { CompareProvider, useCompare } from "@/contexts/CompareContext";
import { CartProvider, useCart } from "@/contexts/CartContext";
import CompareTray from "./CompareTray";
import CompareWithPepita from "./CompareWithPepita";
import CompareProductPicker from "./CompareProductPicker";

vi.mock("@/lib/productsStorage", () => ({
  fetchProducts: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/cartToast", () => ({
  toastAddedToCart: vi.fn(),
}));

function Harness() {
  const { setSelection, addProduct, openCompare, productIds } = useCompare();
  const { items: cartItems } = useCart();
  const [pickerOpen, setPickerOpen] = useState(false);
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
      <button type="button" onClick={() => setPickerOpen(true)}>
        Open Picker
      </button>
      <span data-testid="cart-count">{cartItems.reduce((s, i) => s + i.quantity, 0)}</span>
      <span data-testid="selected-count">{productIds.length}</span>
      <CompareTray />
      <CompareWithPepita />
      <CompareProductPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onLaunchCompare={() => openCompare("picker")}
      />
    </div>
  );
}

describe("Editorial CompareWithPepita + Mobile 2-of-3 Switcher + Searchable Picker", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
  });

  it("renders Pepita's take, expandable sections, mobile 2-of-3 switcher without losing 3rd item, differences-only toggle, and Add to Cart", () => {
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

    // Open Compare with Pepita dialog
    fireEvent.click(screen.getByTestId("compare-tray-open"));
    expect(screen.getByTestId("compare-with-pepita-dialog")).toBeTruthy();
    expect(screen.getByTestId("compare-col-cerluten")).toBeTruthy();
    expect(screen.getByTestId("compare-col-pinealon")).toBeTruthy();
    expect(screen.getByTestId("compare-col-revilab-ml-03")).toBeTruthy();

    // Desktop Pepita's Take mentions all 3; mobile Pepita's Take initially mentions only Cerluten + Pinealon
    const desktopTake = screen.getByTestId("compare-pepitas-take-desktop");
    expect(desktopTake.textContent).toContain("Cerluten");
    expect(desktopTake.textContent).toContain("Pinealon");
    expect(desktopTake.textContent).toContain("Revilab ML 03");

    const mobileTake = screen.getByTestId("compare-pepitas-take-mobile");
    expect(mobileTake.textContent).toContain("Cerluten");
    expect(mobileTake.textContent).toContain("Pinealon");
    expect(mobileTake.textContent).not.toContain("Revilab ML 03");

    // Revilab ML 03 has aligned read-only package slot
    expect(screen.getByTestId("package-slot-revilab-ml-03").textContent).toContain("30 Capsules");

    // Mobile 2-of-3 switcher swaps Revilab ML 03 into view AND updates mobile Pepita's Take without losing 3rd selection
    const switchMl03 = screen.getByTestId("mobile-switch-revilab-ml-03");
    expect(switchMl03.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(switchMl03);
    expect(switchMl03.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("selected-count").textContent).toBe("3");
    expect(screen.getByTestId("compare-pepitas-take-mobile").textContent).toContain("Revilab ML 03");

    // Expand Ingredient overlap & code distinctions accordion
    const overlapAcc = screen.getByTestId("compare-accordion-overlap");
    fireEvent.click(overlapAcc.querySelector("button")!);
    const callout = screen.getByTestId("compare-overlap-callout");
    expect(callout.textContent).toContain("Potential formulation overlap");
    expect(callout.textContent).toContain(
      "Shared biological focus, but not confirmed ingredient equivalence."
    );

    // Expand Safety & authenticity documentation accordion -> Partner No. 296389
    const safetyAcc = screen.getByTestId("compare-accordion-safety");
    fireEvent.click(safetyAcc.querySelector("button")!);
    expect(safetyAcc.textContent).toContain("296389");
    expect(safetyAcc.textContent).toContain("Batch Passport");

    // Show differences only hides identical research-glance row while keeping differing core-composition row
    expect(screen.getByTestId("compare-row-research-glance")).toBeTruthy();
    fireEvent.click(screen.getByTestId("compare-differences-toggle"));
    expect(screen.queryByTestId("compare-row-research-glance")).toBeNull();
    expect(screen.getByTestId("compare-row-core-composition")).toBeTruthy();

    // Add to Cart increments CartContext
    expect(screen.getByTestId("cart-count").textContent).toBe("0");
    fireEvent.click(screen.getByTestId("compare-add-to-cart-cerluten"));
    expect(screen.getByTestId("cart-count").textContent).toBe("1");
  });

  it("filters products by peptide code in CompareProductPicker", () => {
    render(
      <CartProvider>
        <CompareProvider>
          <Harness />
        </CompareProvider>
      </CartProvider>
    );

    fireEvent.click(screen.getByText("Open Picker"));
    expect(screen.getByTestId("compare-product-picker-dialog")).toBeTruthy();

    const search = screen.getByTestId("compare-picker-search");
    fireEvent.change(search, { target: { value: "AC-5" } });
    expect(screen.getByTestId("picker-item-pinealon")).toBeTruthy();
    expect(screen.queryByTestId("picker-item-cerluten")).toBeNull();
  });
});
