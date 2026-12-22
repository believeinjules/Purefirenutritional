// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Product } from "@/lib/productsStorage";

const addToCart = vi.fn();
vi.mock("@/contexts/CartContext", () => ({ useCart: () => ({ addToCart }) }));
vi.mock("@/lib/cartToast", () => ({ toastAddedToCart: vi.fn() }));
vi.mock("@/lib/productsStorage", () => ({ fetchProducts: vi.fn() }));

import { fetchProducts } from "@/lib/productsStorage";
import { products as catalog } from "@/data/products";
import { formatUSD } from "@shared/format-price";
import LearnProductStrip from "./LearnProductStrip";

const mockedFetch = vi.mocked(fetchProducts);

function catalogCopy(): Product[] {
  return structuredClone(catalog) as unknown as Product[];
}

function cards() {
  return screen.getAllByTestId("learn-product-strip-card");
}

beforeEach(() => {
  addToCart.mockClear();
  mockedFetch.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("LearnProductStrip", () => {
  it("renders requested products in the requested order with live prices from fetchProducts()", async () => {
    const list = catalogCopy();
    // Simulate an admin price change in Firestore: the strip must show the live price.
    const ml01 = list.find((p) => p.id === "revilab-ml-01")!;
    ml01.priceUSD = 171;
    mockedFetch.mockResolvedValue(list);

    render(<LearnProductStrip productIds={["revilab-ml-03", "revilab-ml-01"]} />);
    await screen.findByTestId("learn-product-strip");

    expect(cards().map((c) => c.getAttribute("data-product-id"))).toEqual(["revilab-ml-03", "revilab-ml-01"]);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Products discussed in this guide");

    const ml03 = list.find((p) => p.id === "revilab-ml-03")!;
    const prices = screen.getAllByTestId("learn-product-strip-price").map((el) => el.textContent);
    expect(prices).toEqual([formatUSD(ml03.priceUSD), formatUSD(171)]);

    const img = cards()[0].querySelector("img")!;
    expect(img.getAttribute("alt")).toBe(ml03.name);
    expect(within(cards()[1]).getByText("30 Capsules")).toBeTruthy();
    // Single-size products get no size toggle.
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("clicking Add to Cart calls addToCart with the product and quantity 1, and shows confirmation", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const list = catalogCopy();
    mockedFetch.mockResolvedValue(list);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(<LearnProductStrip productIds={["revilab-ml-01"]} />);
    await screen.findByTestId("learn-product-strip");

    await user.click(screen.getByRole("button", { name: "Add Revilab ML 01 to cart" }));
    expect(addToCart).toHaveBeenCalledTimes(1);
    const [product, quantity, size] = addToCart.mock.calls[0];
    expect(product.id).toBe("revilab-ml-01");
    expect(quantity).toBe(1);
    expect(size).toBe("20");
    expect(screen.getByRole("button", { name: "Add Revilab ML 01 to cart" }).textContent).toContain("Added to Cart");

    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(screen.getByRole("button", { name: "Add Revilab ML 01 to cart" }).textContent).toContain("Add to Cart");
  });

  it("disables Add to Cart and shows Out of stock for an out-of-stock product", async () => {
    const list = catalogCopy();
    list.find((p) => p.id === "revilab-ml-03")!.in_stock = false;
    mockedFetch.mockResolvedValue(list);
    const user = userEvent.setup();

    render(<LearnProductStrip productIds={["revilab-ml-01", "revilab-ml-03"]} />);
    await screen.findByTestId("learn-product-strip");

    const oos = within(cards()[1]).getByRole("button", { name: /out of stock/i }) as HTMLButtonElement;
    expect(oos.disabled).toBe(true);
    expect(oos.textContent).toContain("Out of stock");
    await user.click(oos);
    expect(addToCart).not.toHaveBeenCalled();

    const ok = within(cards()[0]).getByRole("button", { name: "Add Revilab ML 01 to cart" }) as HTMLButtonElement;
    expect(ok.disabled).toBe(false);
  });

  it("does not render hidden products, missing ids, or duplicates", async () => {
    const list = catalogCopy();
    // A Firestore doc flagged hidden: true.
    list.push({ ...list[0], id: "secret-formula", name: "Secret Formula", hidden: true } as Product);
    mockedFetch.mockResolvedValue(list);

    render(
      <LearnProductStrip
        productIds={["revilab-ml-01", "calsil-t", "indosine", "panaxod", "secret-formula", "does-not-exist", "revilab-ml-01", "revilab-ml-03"]}
      />
    );
    await screen.findByTestId("learn-product-strip");

    expect(cards().map((c) => c.getAttribute("data-product-id"))).toEqual(["revilab-ml-01", "revilab-ml-03"]);
    expect(screen.queryByText(/Calsil|Indosine|Panaxod|Secret Formula/i)).toBeNull();
  });

  it("renders nothing when every requested product is hidden or missing", async () => {
    mockedFetch.mockResolvedValue(catalogCopy());
    const { container } = render(<LearnProductStrip productIds={["calsil-t", "nope"]} />);
    await act(async () => {});
    expect(container.querySelector("[data-testid=learn-product-strip]")).toBeNull();
  });

  it("switches size on a 20/60 product, updates the price, and passes the selected size to addToCart", async () => {
    const list = catalogCopy();
    const multi = list.find((p) => (p.variants ?? []).length === 2 && (p.variants ?? []).every((v) => v.inStock !== false))!;
    mockedFetch.mockResolvedValue(list);
    const user = userEvent.setup();

    render(<LearnProductStrip productIds={[multi.id]} />);
    await screen.findByTestId("learn-product-strip");

    const group = screen.getByRole("radiogroup", { name: `Size for ${multi.name}` });
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(2);
    const v20 = multi.variants!.find((v) => /20/.test(v.name))!;
    const v60 = multi.variants!.find((v) => /60/.test(v.name))!;

    expect(screen.getByTestId("learn-product-strip-price").textContent).toBe(formatUSD(v20.priceUSD));
    await user.click(radios.find((r) => /60/.test(r.textContent ?? ""))!);
    expect(screen.getByTestId("learn-product-strip-price").textContent).toBe(formatUSD(v60.priceUSD));

    await user.click(screen.getByRole("button", { name: new RegExp(`^Add ${multi.name} \\(60`) }));
    expect(addToCart).toHaveBeenCalledTimes(1);
    expect(addToCart.mock.calls[0][0].id).toBe(multi.id);
    expect(addToCart.mock.calls[0][1]).toBe(1);
    expect(addToCart.mock.calls[0][2]).toBe("60");
  });

  it("treats a product whose variants are all out of stock as out of stock", async () => {
    const list = catalogCopy();
    const multi = list.find((p) => (p.variants ?? []).length === 2)!;
    for (const v of multi.variants!) v.inStock = false;
    mockedFetch.mockResolvedValue(list);

    render(<LearnProductStrip productIds={[multi.id]} />);
    await screen.findByTestId("learn-product-strip");
    const btn = screen.getByRole("button", { name: `${multi.name} is out of stock` }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain("Out of stock");
  });
});
