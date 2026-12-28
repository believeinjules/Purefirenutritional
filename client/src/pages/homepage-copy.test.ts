import { describe, expect, it } from "vitest";
import { PUBLIC_PAGE_HEADS } from "@/lib/seo/publicHeads";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), "utf8");
const index = read("./Index.tsx");

describe("homepage SEO head", () => {
  it("title and meta description are the approved wording", () => {
    const { title, description } = PUBLIC_PAGE_HEADS["/"];
    expect(index).toContain('title={requirePageHead("/").title}');
    expect(index).toContain('description={requirePageHead("/").description}');
    expect(title).toBe("Authorized U.S. Khavinson Retailer | Pure Fire Nutritional");
    expect(description).toMatch(/U\.S\.-based authorized retailer of Khavinson peptide bioregulators/);
    expect(description).toMatch(/cellular health, healthy aging, and longevity/);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(description.length).toBeLessThanOrEqual(160);
  });
});

describe("homepage copy (approved items only)", () => {
  it("removes the homepage trust-points section (Julia, 2026-11-19)", () => {
    expect(index).not.toContain("Why we carry these");
    expect(index).not.toContain('data-testid="home-trust-points"');
    expect(index).not.toContain("const trustPoints");
    expect(index).not.toContain("Grounded in decades of published research.");
    expect(index).not.toContain("Capsules. No needles.");
    expect(index).not.toContain("Taken in short cycles, then paused");
    expect(index).not.toContain("Each formula is matched to one organ or system");
  });

  it("replaces Pharmaceutical Grade and the courses line", () => {
    expect(index).toContain('title: "Quality you can check"');
    expect(index).toContain("Lot number, expiry, and certificate of analysis listed on every product where available.");
    expect(index).toContain("Short. Tissue-specific. Capsules in short cycles, not shots.");
    expect(index).not.toContain("Pharmaceutical Grade");
    expect(index).not.toContain("15M+");
  });

  it("keeps the Evidence-Informed card exactly as it was", () => {
    expect(index).toContain('title: "Evidence-Informed",');
    expect(index).toContain(
      'text: "Our product selection is informed by decades of peptide bioregulation research, published scientific literature, and manufacturer documentation.",'
    );
  });
});


describe("homepage science stat cards", () => {
  it("removes the science stat card block (Julia, 2026-11-18)", () => {
    expect(index).not.toContain("Peptide levels in a 55-year-old");
    expect(index).not.toContain("Amino acids in Epitalon (Ala-Glu-Asp-Gly)");
    expect(index).not.toContain("Duration of effect per course");
    expect(index).not.toContain("10×");
    expect(index).not.toContain("4–6 mo");
    expect(index).not.toContain("20–40%");
    expect(index).not.toMatch(/Potential increase in mean lifespan/);
  });
});

describe("claims removed from other pages", () => {
  it("no 15M+, pharmaceutical-grade or 20–40% lifespan claims outside the homepage", () => {
    for (const rel of ["./Science.tsx", "./About.tsx", "./FAQ.tsx", "./learn/WhatAreKhavinsonPeptides.tsx", "../data/products.ts"]) {
      const s = read(rel);
      expect(s, rel).not.toMatch(/15M\+|Patients Supported/);
      expect(s, rel).not.toMatch(/pharmaceutical[- ]grade/i);
      expect(s, rel).not.toMatch(/20[–-]40\s*%/);
    }
  });
});

describe("shared footer (Julia, 2026-11-12)", () => {
  it("uses U.S. in the authorized-retailer line", () => {
    const footer = read("../components/Footer.tsx");
    expect(footer).toContain("Authorized U.S. retailer of Khavinson peptide bioregulators.");
    expect(footer).not.toContain("Authorized US retailer of Khavinson peptide bioregulators.");
  });
});

describe("homepage and footer system destinations (Julia, 2026-11-28)", () => {
  it("Our Products footer links Brain, Recovery and Organ to shop-by-system filters", () => {
    const footer = read("../components/Footer.tsx");
    expect(footer).toMatch(/href="\/products\?system=brain"[\s\S]*?Brain & Cognitive Vitality/);
    expect(footer).toMatch(/href="\/products\?system=recovery"[\s\S]*?Recovery & Resilience/);
    expect(footer).toMatch(/href="\/products\?system=organ"[\s\S]*?Organ & Foundational Support/);
    expect(footer).toMatch(/href="\/products\?system=longevity"[\s\S]*?Longevity & Healthy Aging/);
    expect(footer).toMatch(/href="\/products\?category=NUTRITIONAL\+SUPPLEMENTS"[\s\S]*?Nutritional Supplements/);
  });

  it("homepage system-card CTAs for Brain, Recovery and Organ use the shop-by-system filters", () => {
    // Dec 19, 2026 (Julia, v2 brief): the four functional tabs are restored and the
    // per-tab Explore CTAs are replaced by one permanent Revilab collection link.
    expect(index).toContain('title: "Brain & Cognitive Vitality"');
    expect(index).toContain('productIds: ["revilab-ml-06", "svetinorm", "pielotax"]');
    expect(index).not.toContain("Multi-System Series");
    expect(index).toContain("Explore targeted peptide formulations by area of interest.");
    const shelf = read("../components/home/GuidedSystemShelf.tsx");
    expect(shelf).toContain("Discover the Revilab Collection");
    expect(shelf).toContain('REVILAB_COLLECTION_PATH = "/products/collection/revilab"');
    expect(shelf).not.toContain("Ask Pepita");
    expect(index).not.toContain('href: "/products?category=PEPTIDE+BIOREGULATORS"');
  });
});
