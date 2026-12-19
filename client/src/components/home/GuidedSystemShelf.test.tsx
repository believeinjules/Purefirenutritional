// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GuidedSystemShelf, { classificationLabel, type GuidedCategory } from "./GuidedSystemShelf";

vi.mock("@/lib/productsStorage", async () => {
  const { products } = await import("@/data/products");
  return { fetchProducts: vi.fn(async () => products) };
});

const categories: GuidedCategory[] = [
  { id: "multi-system", title: "Multi-System Series", isNew: true, description: "Multi-system description.", productIds: ["revilab-ml-01", "revilab-ml-03", "revilab-ml-04"], href: "/products/collection/revilab", cta: "Explore Revilab Series" },
  { id: "recovery", title: "Recovery & Resilience", description: "Recovery description.", productIds: ["gotratix", "chelohart", "sigumir"], href: "/products?system=recovery", cta: "Explore Recovery Tools" },
  { id: "longevity", title: "Longevity & Healthy Aging", description: "Longevity description.", productIds: ["endoluten", "revilab-anti-age", "revilab-pro-elements"], href: "/products?system=longevity", cta: "Explore Longevity" },
  { id: "organ", title: "Organ & Foundational Support", description: "Organ description.", productIds: ["suprefort", "svetinorm", "pielotax"], href: "/products?system=organ", cta: "Explore Foundational Support" },
];

afterEach(cleanup);

describe("GuidedSystemShelf", () => {
  it("defaults to Multi-System Series (with a NEW pill) and shows ML 01, ML 03, ML 04 at the live catalog price", async () => {
    const { products } = await import("@/data/products");
    render(<GuidedSystemShelf categories={categories} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(4);
    expect(screen.getByRole("tab", { name: /Multi-System Series/ }).getAttribute("aria-selected")).toBe("true");
    expect(within(tabs[0]).getByTestId("guided-shelf-new").textContent).toBe("New");
    const cards = await screen.findAllByTestId("guided-shelf-card");
    expect(cards.map((c) => within(c).getByRole("heading").textContent)).toEqual(["Revilab ML 01", "Revilab ML 03", "Revilab ML 04"]);
    ["revilab-ml-01", "revilab-ml-03", "revilab-ml-04"].forEach((id, i) => {
      const price = products.find((p) => p.id === id)!.priceUSD;
      expect(within(cards[i]).getByTestId("guided-shelf-price").textContent).toBe("$" + price);
      expect(within(cards[i]).getByTestId("guided-shelf-badge").textContent).toBe("Revilab");
    });
    const explore = screen.getByRole("button", { name: /Explore Revilab Series/ });
    expect(explore.closest("a")?.getAttribute("href")).toBe("/products/collection/revilab");
  });

  it("switches products, description and Explore link when another tab is chosen", async () => {
    render(<GuidedSystemShelf categories={categories} />);
    await userEvent.click(screen.getByRole("tab", { name: "Longevity & Healthy Aging" }));
    const cards = await screen.findAllByTestId("guided-shelf-card");
    expect(cards.map((c) => within(c).getByRole("heading").textContent)).toEqual(["Endoluten", "Revilab Anti-A.G.E.", "Revilab Pro Elements"]);
    expect(screen.getByText("Longevity description.")).toBeTruthy();
    const explore = screen.getByRole("button", { name: /Explore Longevity/ });
    expect(explore.closest("a")?.getAttribute("href")).toBe("/products?system=longevity");
  });

  it("shows live catalog prices and links image and title to the product page", async () => {
    const { products } = await import("@/data/products");
    render(<GuidedSystemShelf categories={categories} />);
    await userEvent.click(screen.getByRole("tab", { name: "Recovery & Resilience" }));
    const cards = await screen.findAllByTestId("guided-shelf-card");
    expect(cards.map((c) => within(c).getByRole("heading").textContent)).toEqual(["Gotratix", "Chelohart", "Sigumir"]);
    const gotratix = products.find((p) => p.id === "gotratix")!;
    expect(within(cards[0]).getByTestId("guided-shelf-price").textContent).toBe("$" + gotratix.priceUSD);
    const links = within(cards[0]).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links.every((h) => h === "/products/gotratix")).toBe(true);
    expect(links.length).toBeGreaterThanOrEqual(3);
  });

  it("labels classes from collection tags", () => {
    expect(classificationLabel("sigumir")).toBe("Cytomax");
    expect(classificationLabel("suprefort")).toBe("Cytomax");
    expect(classificationLabel("revilab-pro-elements")).toBe("Revilab");
  });
});
