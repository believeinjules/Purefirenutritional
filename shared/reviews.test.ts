import { describe, expect, it } from "vitest";
import {
  INITIAL_VISIBLE_REVIEWS,
  hasHealthClaim,
  isPublicReview,
  reviewDisplayName,
  reviewsJsonLd,
  summarize,
  summarizeByProduct,
  toPublicReview,
  visibleProductReviews,
  type ReviewDoc,
} from "./reviews";

const base: ReviewDoc = {
  productId: "vladonix",
  firstName: "Jane",
  lastInitial: "doe",
  date: "2026-09-01",
  text: "Easy to take, arrived quickly and well packed.",
  rating: 5,
  verified: true,
  approved: true,
  permission: true,
};

describe("review visibility", () => {
  it("shows only approved reviews with permission", () => {
    expect(isPublicReview(base)).toBe(true);
    expect(isPublicReview({ ...base, approved: false })).toBe(false);
    expect(isPublicReview({ ...base, permission: false })).toBe(false);
    expect(isPublicReview({ ...base, rating: 0 })).toBe(false);
    expect(isPublicReview({ ...base, rating: 4.5 })).toBe(false);
    expect(isPublicReview(null)).toBe(false);
  });

  it("allows a stars-only review (no text) for a product, never for a service review", () => {
    expect(isPublicReview({ ...base, text: "" })).toBe(true);
    expect(isPublicReview({ ...base, text: "  " })).toBe(true);
    expect(isPublicReview({ ...base, text: "", rating: 0 })).toBe(false);
    expect(isPublicReview({ ...base, text: "", kind: "service" })).toBe(false);
    expect(toPublicReview("s1", { ...base, text: "" }).text).toBe("");
  });

  it("does not filter a plain positive mention of skin (publishing it is Julia's call)", () => {
    expect(hasHealthClaim("14 days helped with my skin issues and I loved it.")).toBe(false);
    expect(isPublicReview({ ...base, text: "14 days helped with my skin issues and I loved it." })).toBe(true);
  });

  it("never shows cured / treated / fixed claims, even when approved", () => {
    for (const text of [
      "This cured my insomnia",
      "It treated my joint problem",
      "Totally fixed my thyroid",
      "My doctor says it reversed things",
      "I no longer need my pills",
      "I came off my meds",
    ]) {
      expect(hasHealthClaim(text), text).toBe(true);
      expect(isPublicReview({ ...base, text })).toBe(false);
    }
    expect(hasHealthClaim("I like how simple the routine is")).toBe(false);
  });

  it("formats names as 'First L.' and never exposes extra fields", () => {
    expect(reviewDisplayName("Jane", "doe")).toBe("Jane D.");
    expect(reviewDisplayName("Jane", "")).toBe("Jane");
    const pub = toPublicReview("r1", { ...base, email: "x@y.z" } as ReviewDoc);
    expect(pub).toEqual({
      id: "r1",
      productId: "vladonix",
      displayName: "Jane D.",
      date: "2026-09-01",
      text: base.text,
      rating: 5,
      verified: true,
      kind: "product",
      tagLabel: "Verified buyer",
    });
  });

  it("summarizes counts and averages", () => {
    expect(summarize([])).toEqual({ count: 0, average: 0 });
    expect(summarize([{ rating: 5 }, { rating: 4 }])).toEqual({ count: 2, average: 4.5 });
    const pubs = [toPublicReview("a", base), toPublicReview("b", { ...base, productId: "x", rating: 3 })];
    expect(summarizeByProduct(pubs)).toEqual({
      vladonix: { count: 1, average: 5 },
      x: { count: 1, average: 3 },
    });
  });
});

describe("visibleProductReviews and reviewsJsonLd", () => {
  const pub = toPublicReview("r1", base);

  it("keeps only this product's reviews, stars-only ones included", () => {
    const other = { ...pub, id: "r2", productId: "endoluten" };
    const starsOnly = { ...pub, id: "r3", text: "" };
    const general = { ...pub, id: "r4", kind: "general" as const };
    expect(visibleProductReviews("vladonix", [pub, other, starsOnly, general])).toEqual([pub, starsOnly]);
  });

  it("counts a stars-only review and leaves reviewBody out of its schema node", () => {
    const starsOnly = { ...pub, id: "r3", text: "", rating: 3 };
    const ld = reviewsJsonLd(
      { id: "vladonix", name: "Vladonix", url: "https://www.purefirenutritional.com/products/vladonix" },
      [pub, starsOnly],
    );
    expect(ld?.aggregateRating).toMatchObject({ ratingValue: 4, reviewCount: 2 });
    const nodes = ld?.review as Array<Record<string, unknown>>;
    expect(nodes).toHaveLength(2);
    expect(nodes[1]).not.toHaveProperty("reviewBody");
    expect(nodes[1]).toMatchObject({ reviewRating: { ratingValue: 3 } });
  });

  it("marks up only as many reviews as the page shows up front", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ ...pub, id: "m" + i }));
    const ld = reviewsJsonLd({ id: "vladonix", name: "Vladonix", url: "https://x.test/p" }, many);
    expect((ld?.review as unknown[]).length).toBe(INITIAL_VISIBLE_REVIEWS);
    expect(ld?.aggregateRating).toMatchObject({ reviewCount: 6 });
  });

  it("emits AggregateRating only for those same visible reviews", () => {
    const ld = reviewsJsonLd(
      { id: "vladonix", name: "Vladonix", url: "https://www.purefirenutritional.com/products/vladonix" },
      [pub, { ...pub, id: "r2", productId: "endoluten", text: "Other product" }],
    );
    expect(ld?.aggregateRating).toMatchObject({ ratingValue: 5, reviewCount: 1 });
    expect(ld?.review).toEqual([
      expect.objectContaining({ reviewBody: pub.text, author: { "@type": "Person", name: pub.displayName } }),
    ]);
    expect(
      reviewsJsonLd(
        { id: "vladonix", name: "Vladonix", url: "https://www.purefirenutritional.com/products/vladonix" },
        [{ ...pub, productId: "endoluten" }],
      ),
    ).toBeNull();
  });
});
