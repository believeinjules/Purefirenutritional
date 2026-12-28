import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { PHASE2_COPY } from "../../client/src/data/pdpCopy/phase2";
import { docToProduct } from "../../client/src/lib/productsStorage";
import { buildCompareRecord } from "../compare";
import { compositionText, PRODUCT_FACTS } from "../product-facts";
import { buildCatalog, mergeCatalog } from "./catalog";
import { GENERAL_PEPTIDE_SOURCE } from "./product-brief";
import { getProductData, verified } from "./product-data";
import { answerPeppy } from "./respond";

const catalog = buildCatalog(products as never);
const ask = async (message: string) =>
  (await answerPeppy({ message }, { catalog, callLlm: async () => Promise.reject(new Error("offline")) })).response;

describe("one composition source", () => {
  it("serves every product's ingredients from shared/product-facts.json", () => {
    for (const p of products) {
      const facts = PRODUCT_FACTS[p.id];
      if (!facts) continue;
      expect(p.ingredients ?? [], p.id).toEqual(facts.composition ?? []);
      if (getProductData(p.id)) {
        expect(verified(p.id, "ingredients"), p.id).toBe(compositionText(p.id));
        expect(getProductData(p.id)!.ingredients.value ?? null, p.id).toBe(compositionText(p.id));
      }
      const label = PHASE2_COPY[p.id]?.labelLines;
      if (label && facts.composition?.length) expect(label, p.id).toEqual(facts.composition);
    }
  });

  it("ignores stale Firestore ingredients and copy", () => {
    const stale = { id: "retisil", name: "Retisil", category: "NUTRITIONAL SUPPLEMENTS", priceUSD: 27, description: "Lutein formula.", benefits: ["Lutein"], ingredients: ["Lutein"] };
    const store = docToProduct("retisil", stale);
    expect(store.ingredients).toEqual(PRODUCT_FACTS.retisil.composition);
    expect(store.description).not.toMatch(/lutein/i);
    expect(store.benefits?.join(" ")).not.toMatch(/lutein/i);
    const pepita = mergeCatalog(products as never, [stale]).get("retisil")!;
    expect(pepita.ingredients).toEqual(PRODUCT_FACTS.retisil.composition);
    expect(pepita.summary).not.toMatch(/lutein/i);
    expect(docToProduct("ensil", { name: "Ensil", ingredients: ["Other"] }).ingredients).toEqual(PRODUCT_FACTS.ensil.composition);
  });

  it("describes Retisil and Digemax by their manufacturer composition", async () => {
    const retisil = JSON.stringify([PRODUCT_FACTS.retisil.pdp, PHASE2_COPY.retisil, catalog.get("retisil")]);
    expect(retisil).not.toMatch(/zeaxanthin/i);
    expect(retisil).toMatch(/bilberry/i);
    const digemax = JSON.stringify([PRODUCT_FACTS.digemax.pdp, PHASE2_COPY.digemax, catalog.get("digemax")]);
    expect(digemax).not.toMatch(/digestive enzyme/i);
    expect(digemax).toMatch(/lactulose/i);
    const record = buildCompareRecord({ id: "digemax", name: "Digemax" });
    expect(record.ingredients.map(i => i.raw)).toEqual(PRODUCT_FACTS.digemax.composition);
    expect((await ask("What are the ingredients in Digemax?")).summary).toMatch(/Lactulose/);
  });

  it("states ingredient cautions on safety questions", async () => {
    for (const q of ["Is Digemax safe?", "Can I take Digemax with my medications?", "Can I take Digemax with antidepressants?"])
      expect((await ask(q)).summary, q).toMatch(/St\. John's wort/);
    expect((await ask("Can I take Retisil with my medications?")).summary).toMatch(/Licorice/);
    const ai = await answerPeppy({ message: "Is Digemax safe?" }, {
      catalog,
      callLlm: async () => JSON.stringify({ summary: "Digemax has not been through systematic safety studies.", learnMore: [], sections: [], sourceIds: [], evidenceNote: "", products: [], followUps: [], suggestions: [] }),
    });
    expect(ai.meta.llm).toBe("ok");
    expect(ai.response.summary).toMatch(/St\. John's wort/);
  });
});

describe("antioxidant and metabolism discovery", () => {
  const ids = (r: { products: { product: { id: string } }[] }) => r.products.map(c => c.product.id);

  it("finds antioxidant products", async () => {
    const r = await ask("Which products in your catalog are formulated for antioxidant support?");
    expect(ids(r)).toContain("complex-3r");
    expect(r.products.length).toBe(3);
    expect(ids(await ask("Do you have anything for oxidative stress?"))).toContain("complex-3r");
  });

  it("explains metabolism without inferring symptoms", async () => {
    const r = await ask("Which products are formulated to support normal energy metabolism or metabolic balance?");
    expect(r.summary).toMatch(/thyroid/);
    expect(r.summary).toMatch(/pancreas/);
    expect(r.summary).toMatch(/liver/);
    expect(r.summary + r.followUps.join(" ")).not.toMatch(/tired|fatigue|iron|sleep/i);
    expect(r.products.length).toBe(3);
  });

  it.each([
    ["Which products support cellular energy metabolism?", "ensil"],
    ["Which products support thyroid-related metabolism?", "thyreogen"],
    ["Which products support pancreatic and glucose metabolism?", "suprefort"],
    ["Which products support liver-related metabolism?", "svetinorm"],
  ])("%s", async (q, id) => {
    const r = await ask(q);
    expect(ids(r)[0]).toBe(id);
    expect(r.followUps).toEqual([]);
  });

  it("keeps other wellness product questions free of symptom follow-ups", async () => {
    for (const q of ["Which products support detox?", "Which products support bone health?", "Which products support immunity and energy and sleep?"]) {
      const r = await ask(q);
      expect(r.products.length, q).toBeGreaterThan(0);
      expect(r.followUps, q).toEqual([]);
    }
    expect((await ask("I'm always tired, which products help?")).followUps.length).toBeGreaterThan(0);
  });
});

describe("Khavinson research coverage", () => {
  it.each(["Bonomarlot", "Gotratix", "Testoluten", "Cerluten", "Chitomur", "Libidon", "Ovagen", "Stamakort", "Suprefort", "Svetinorm", "Taxorest", "Zhenoluten"])(
    "%s cites tissue-related research",
    async name => {
      const r = await ask("What is " + name + "?");
      expect(r.research.length).toBeGreaterThan(0);
      expect(r.research.map(s => s.id)).not.toContain(GENERAL_PEPTIDE_SOURCE);
    }
  );

  it.each(["Bonothyrk", "Glandokort"])("%s says its mechanism is general", async name => {
    const r = await ask("What is " + name + "?");
    expect(r.summary).toMatch(/general proposed mechanism/);
  });
});
