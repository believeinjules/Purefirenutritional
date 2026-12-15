import { describe, expect, it } from "vitest";
import { allProducts } from "../client/src/data/products";
import { ANIMAL_TISSUE_PRODUCT_IDS } from "./commerce-config";

/**
 * The U.K. animal-tissue list is explicit, never inferred at runtime. This test keeps it
 * honest against the catalog text: every listed id exists and its own description or
 * ingredient list says it is a natural animal-tissue extract, and any catalog product
 * that says the same is on the list.
 */
const text = (p: (typeof allProducts)[number]) =>
  JSON.stringify([p.description, p.seriesInfo, p.ingredients]);
const SAYS_ANIMAL_TISSUE = /natural peptide bioregulators extracted from specific (animal )?organs and tissues|extracted from (the |\w+ )?tissue of young animals|from young calves/i;

describe("U.K. animal-tissue product list", () => {
  const byId = new Map(allProducts.map((p) => [p.id, p]));

  it("every listed id is a catalog product", () => {
    for (const id of ANIMAL_TISSUE_PRODUCT_IDS) expect(byId.has(id), id).toBe(true);
  });

  it("every listed product's catalog text says it is a natural animal-tissue extract", () => {
    for (const id of ANIMAL_TISSUE_PRODUCT_IDS) {
      expect(text(byId.get(id)!), id).toMatch(SAYS_ANIMAL_TISSUE);
    }
  });

  it("no catalog product that says it is a natural animal-tissue extract is missing from the list", () => {
    const missing = allProducts.filter((p) => SAYS_ANIMAL_TISSUE.test(text(p)) && !ANIMAL_TISSUE_PRODUCT_IDS.includes(p.id as never));
    expect(missing.map((p) => p.id)).toEqual([]);
  });

  it("the synthetic Cytogens are not on the list", () => {
    for (const id of ["cartalax", "crystagen", "vesugen", "chonluten", "ovagen", "pinealon"]) {
      expect(ANIMAL_TISSUE_PRODUCT_IDS).not.toContain(id);
    }
  });
});
