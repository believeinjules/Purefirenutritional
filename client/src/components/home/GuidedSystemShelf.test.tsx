// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GuidedSystemShelf, { REVILAB_COLLECTION_PATH, type GuidedCategory } from "./GuidedSystemShelf";

vi.mock("@/lib/productsStorage", async () => {
  const { products } = await import("@/data/products");
  return { fetchProducts: vi.fn(async () => products) };
});

const categories: GuidedCategory[] = [
  { id: "brain", title: "Brain & Cognitive Vitality", description: "Brain description.", productIds: ["revilab-ml-03", "cerluten", "pinealon"] },
  { id: "recovery", title: "Recovery & Resilience", description: "Recovery description.", productIds: ["revilab-ml-04", "gotratix", "chelohart"] },
  { id: "longevity", title: "Longevity & Healthy Aging", description: "Longevity description.", productIds: ["revilab-ml-01", "endoluten", "revilab-anti-age"] },
  { id: "organ", title: "Organ & Foundational Support", description: "Organ description.", productIds: ["revilab-ml-06", "svetinorm", "pielotax"] },
];

const names = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);

afterEach(cleanup);

describe("GuidedSystemShelf (v2 asymmetrical shelf)", () => {
  it("defaults to Brain & Cognitive Vitality with ML 03 featured, then Cerluten and Pinealon", async () => {
    render(<GuidedSystemShelf categories={categories} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Brain & Cognitive Vitality",
      "Recovery & Resilience",
      "Longevity & Healthy Aging",
      "Organ & Foundational Support",
    ]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    await screen.findByTestId("guided-shelf-featured");
    expect(names()).toEqual(["Revilab ML 03", "Cerluten", "Pinealon"]);
    expect(screen.getByTestId("guided-shelf-featured-label").textContent).toBe("Featured Formulation");
    expect(screen.queryByTestId("guided-shelf-new")).toBeNull();
    expect(screen.queryByTestId("guided-shelf-badge")).toBeNull();
    expect(screen.queryByText(/Ask Pepita/)).toBeNull();
  });

  it("shows each tab's featured Revilab product first, with live catalog prices", async () => {
    const { products } = await import("@/data/products");
    render(<GuidedSystemShelf categories={categories} />);
    const expected: Record<string, string[]> = {
      "Recovery & Resilience": ["Revilab ML 04", "Gotratix", "Chelohart"],
      "Longevity & Healthy Aging": ["Revilab ML 01", "Endoluten", "Revilab Anti-A.G.E."],
      "Organ & Foundational Support": ["Revilab ML 06", "Svetinorm", "Pielotax"],
    };
    for (const [tab, list] of Object.entries(expected)) {
      await userEvent.click(screen.getByRole("tab", { name: tab }));
      await screen.findByRole("heading", { name: list[0] });
      expect(names()).toEqual(list);
      const cards = [screen.getByTestId("guided-shelf-featured"), ...screen.getAllByTestId("guided-shelf-card")];
      list.forEach((name, i) => {
        const price = products.find((p) => p.name === name)!.priceUSD;
        expect(within(cards[i]).getByTestId("guided-shelf-price").textContent).toBe("$" + price);
      });
    }
    expect(screen.getByText("Organ description.")).toBeTruthy();
  });

  it("makes the whole card one link to the product page and shows quantities", async () => {
    render(<GuidedSystemShelf categories={categories} />);
    const featured = await screen.findByTestId("guided-shelf-featured");
    expect(featured.tagName).toBe("A");
    expect(featured.getAttribute("href")).toBe("/products/revilab-ml-03");
    expect(within(featured).queryAllByRole("link")).toHaveLength(0);
    expect(within(featured).getByText("30 Capsules")).toBeTruthy();
    const cerluten = screen.getAllByTestId("guided-shelf-card")[0];
    expect(cerluten.getAttribute("href")).toBe("/products/cerluten");
    expect(within(cerluten).getByText("20 or 60 Capsules")).toBeTruthy();
  });

  it("links permanently to the Revilab collection", async () => {
    render(<GuidedSystemShelf categories={categories} />);
    const link = screen.getByTestId("guided-shelf-revilab-link");
    expect(link.getAttribute("href")).toBe(REVILAB_COLLECTION_PATH);
    await userEvent.click(screen.getByRole("tab", { name: "Organ & Foundational Support" }));
    expect(screen.getByTestId("guided-shelf-revilab-link").getAttribute("href")).toBe("/products/collection/revilab");
  });
});
