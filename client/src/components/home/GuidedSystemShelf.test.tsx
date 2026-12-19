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
  { id: "brain", title: "Brain & Cognitive Vitality", description: "Brain description.", productIds: ["prime-peptide-brain", "cerluten", "pinealon"], href: "/products?system=brain", cta: "Explore Cognitive Support" },
  { id: "recovery", title: "Recovery & Resilience", description: "Recovery description.", productIds: ["gotratix", "chelohart", "revilab-ml-04"], href: "/products?system=recovery", cta: "Explore Recovery Tools" },
  { id: "longevity", title: "Longevity & Healthy Aging", description: "Longevity description.", productIds: ["endoluten", "revilab-anti-age", "gpl-man"], href: "/products?system=longevity", cta: "Explore Longevity" },
  { id: "organ", title: "Organ & Foundational Support", description: "Organ description.", productIds: ["vladonix", "svetinorm", "thyreogen"], href: "/products?system=organ", cta: "Explore Foundational Support" },
];

afterEach(cleanup);

describe("GuidedSystemShelf", () => {
  it("defaults to Brain & Cognitive Vitality with exactly three catalog cards", async () => {
    render(<GuidedSystemShelf categories={categories} />);
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(screen.getByRole("tab", { name: "Brain & Cognitive Vitality" }).getAttribute("aria-selected")).toBe("true");
    const cards = await screen.findAllByTestId("guided-shelf-card");
    expect(cards).toHaveLength(3);
    expect(cards.map((c) => within(c).getByRole("heading").textContent)).toEqual(["Prime Peptide Brain", "Cerluten", "Pinealon"]);
    expect(within(cards[1]).getByTestId("guided-shelf-badge").textContent).toBe("Cytomax");
    expect(within(cards[2]).getByTestId("guided-shelf-badge").textContent).toBe("Cytogen");
    expect(screen.getByRole("button", { name: /Explore Cognitive Support/ })).toBeTruthy();
  });

  it("switches products, description and Explore link when another tab is chosen", async () => {
    render(<GuidedSystemShelf categories={categories} />);
    await userEvent.click(screen.getByRole("tab", { name: "Longevity & Healthy Aging" }));
    const cards = await screen.findAllByTestId("guided-shelf-card");
    expect(cards.map((c) => within(c).getByRole("heading").textContent)).toEqual(["Endoluten", "Revilab Anti-A.G.E.", "GPL Man"]);
    expect(screen.getByText("Longevity description.")).toBeTruthy();
    const explore = screen.getByRole("button", { name: /Explore Longevity/ });
    expect(explore.closest("a")?.getAttribute("href")).toBe("/products?system=longevity");
  });

  it("shows live catalog prices and links image and title to the product page", async () => {
    const { products } = await import("@/data/products");
    render(<GuidedSystemShelf categories={categories} />);
    const cards = await screen.findAllByTestId("guided-shelf-card");
    const cerluten = products.find((p) => p.id === "cerluten")!;
    expect(within(cards[1]).getByTestId("guided-shelf-price").textContent).toBe("$" + cerluten.priceUSD);
    const links = within(cards[1]).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links.every((h) => h === "/products/cerluten")).toBe(true);
    expect(links.length).toBeGreaterThanOrEqual(3);
  });

  it("labels classes from collection tags", () => {
    expect(classificationLabel("prime-peptide-brain")).toBe("Prime Peptide");
    expect(classificationLabel("revilab-ml-04")).toBe("Revilab");
    expect(classificationLabel("gpl-man")).toBe("GPL");
  });
});
