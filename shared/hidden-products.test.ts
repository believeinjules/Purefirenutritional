import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { HIDDEN_PRODUCT_IDS, isHiddenProduct } from "./hidden-products";
import { allProducts, products, getProductById } from "../client/src/data/products";
import { toPeppyProduct } from "./peppy/catalog";
import { firestoreDocToPriceable } from "../api/_lib/catalog";

describe("hidden products", () => {
  it("are dropped from the storefront catalog but kept in the full catalog", () => {
    for (const id of Array.from(HIDDEN_PRODUCT_IDS)) {
      expect(allProducts.some((p) => p.id === id), id).toBe(true);
      expect(products.some((p) => p.id === id), id).toBe(false);
      expect(getProductById(id), id).toBeUndefined();
    }
  });

  it("are not offered by Pepita or priceable from Firestore", () => {
    for (const p of allProducts.filter((x) => HIDDEN_PRODUCT_IDS.has(x.id))) {
      expect(toPeppyProduct(p as never), p.id).toBeNull();
      expect(firestoreDocToPriceable(p.id, p as never), p.id).toBeNull();
    }
  });

  it("old product URLs redirect to /products (vercel.json), like the other hidden products", () => {
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as {
      redirects: Array<{ source: string; destination: string; permanent?: boolean }>;
    };
    const rule = vercel.redirects.find((r) => r.source.startsWith("/products/:id(") && r.destination === "/products");
    expect(rule).toBeDefined();
    const ids = rule!.source.match(/\(([^)]+)\)/)![1].split("|");
    // Replaced products redirect to their replacement instead (checked below).
    for (const id of Array.from(HIDDEN_PRODUCT_IDS)) if (id !== "anti-wrinkle-serum-7") expect(ids, id).toContain(id);
  });

  it("Calsil-T and Indosine are hidden (on hold) and stay hidden even if Firestore lists them", () => {
    for (const id of ["calsil-t", "indosine"]) {
      expect(HIDDEN_PRODUCT_IDS.has(id), id).toBe(true);
      expect(getProductById(id), id).toBeUndefined();
      expect(isHiddenProduct({ id, hidden: false, active: true }), id).toBe(true);
    }
  });

  it("Panaxod is hidden (off the shop, Pepita, pairings and similar products)", () => {
    expect(HIDDEN_PRODUCT_IDS.has("panaxod")).toBe(true);
    expect(getProductById("panaxod")).toBeUndefined();
  });

  it("honors hidden / active flags on any product", () => {
    expect(isHiddenProduct({ id: "endoluten", hidden: true })).toBe(true);
    expect(isHiddenProduct({ id: "endoluten", active: false })).toBe(true);
    expect(isHiddenProduct({ id: "endoluten" })).toBe(false);
  });

  it("the retired Anti-Wrinkle Serum №7 URL redirects permanently to Revilab Evolution Anti-A.G.E. Serum №5", () => {
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as {
      redirects: Array<{ source: string; destination: string; statusCode?: number }>;
    };
    const rule = vercel.redirects.find((r) => r.source === "/products/anti-wrinkle-serum-7");
    expect(rule).toMatchObject({ destination: "/products/revilab-anti-age-serum-5", statusCode: 301 });
    // The replacement rule comes before the discontinued-products rule that sends old URLs to /products.
    const group = vercel.redirects.findIndex((r) => r.destination === "/products" && r.source.startsWith("/products/:id("));
    expect(vercel.redirects.indexOf(rule!)).toBeLessThan(group);
    expect(isHiddenProduct({ id: "anti-wrinkle-serum-7" })).toBe(true);
    expect(products.some((p) => p.id === "revilab-anti-age-serum-5")).toBe(true);
  });
});
