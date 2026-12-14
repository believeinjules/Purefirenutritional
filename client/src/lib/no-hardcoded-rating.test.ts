import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { products } from "@/data/products";
import { docToProduct } from "@/lib/productsStorage";
import { render } from "../entry-server";
import type { PublicReview } from "@shared/reviews";

/** Stars come only from published reviews. A product's own "rating" (code catalog or old Firestore doc) is never shown. */
describe("hardcoded product ratings are ignored", () => {
  it("the code catalog has no rating on any product", () => {
    expect(products.filter((p) => "rating" in p)).toEqual([]);
    const src = fs.readFileSync(path.resolve(__dirname, "../data/products.ts"), "utf8");
    expect(src).not.toMatch(/^\s*rating:/m);
  });

  it("a Firestore product doc that still carries rating: 4.8 loads without it", () => {
    const product = docToProduct("endoluten", { name: "Endoluten", category: "PEPTIDE BIOREGULATORS", priceUSD: 50, rating: 4.8 });
    expect(product).not.toHaveProperty("rating");
  });

  it("product pages and the shop grid show no stars or rating schema when there are no reviews", () => {
    for (const route of ["/products/endoluten", "/products/cerluten", "/products"]) {
      const { html, helmet } = render(route);
      expect(html, route).not.toMatch(/out of 5 stars/);
      expect(html, route).not.toMatch(/fill-amber-400/);
      expect(helmet.script.toString(), route).not.toMatch(/aggregateRating|ratingValue|reviewCount/);
    }
  });

  it("an old rating on the product handed to the page does not become stars or schema", () => {
    const { html, helmet } = render("/products/endoluten", { product: { ...(products.find((p) => p.id === "endoluten") as object), rating: 4.9 } as never });
    expect(html).not.toMatch(/out of 5 stars/);
    expect(helmet.script.toString()).not.toMatch(/aggregateRating|ratingValue/);
  });

  it("stars come from the reviews that exist: average and count are computed from them", () => {
    const make = (id: string, rating: number, text: string): PublicReview => ({
      id, productId: "endoluten", displayName: "T. T.", date: "2026-12-14", text, rating, verified: false, kind: "product",
    });
    const { html, helmet } = render("/products/endoluten", { reviews: [make("a", 5, "Great."), make("b", 4, "Good."), make("c", 4, "")] });
    expect(html).toMatch(/4\.3 out of 5 stars from 3 reviews/);
    expect(html).toContain("Great.");
    const ld = JSON.parse(/<script[^>]*ld\+json[^>]*>((?:(?!<\/script>)[\s\S])*aggregateRating[\s\S]*?)<\/script>/.exec(helmet.script.toString())![1]!);
    expect(ld.aggregateRating).toMatchObject({ ratingValue: 4.3, reviewCount: 3 });
    expect(ld.review).toHaveLength(3);
    expect(ld.review[2]).not.toHaveProperty("reviewBody");
  });

  it("no disclaimer line is shown near the reviews", () => {
    const { html } = render("/products/endoluten");
    expect(html).not.toMatch(/verified buyers\. We don/);
    expect(html).not.toMatch(/medical conditions or treatment/);
  });
});
