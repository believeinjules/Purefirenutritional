import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { isHiddenProduct } from "../hidden-products";
import { withoutMisattribution, isSoundCardCopy } from "./attribution";
import { buildCatalog } from "./catalog";
import { citedSourcesOnly } from "./citations";
import { customerWording } from "./communication";
import { GOAL_CHOICES } from "./discovery";
import { analyze, composeFallback, pickSources } from "./engine";
import { answerPeppy, llmCandidates } from "./respond";
import type { PeppyHistoryTurn, PeppyResponse } from "./types";
import { validateLlmAnswer } from "./validate";

const catalog = buildCatalog(products as never);
const all = Array.from(catalog.values());

async function ask(message: string, history: PeppyHistoryTurn[] = []) {
  return answerPeppy({ message, history }, { catalog, callLlm: async () => Promise.reject(new Error("offline")) });
}
const ids = (r: PeppyResponse) => r.products.map(p => p.product.id);
const turn = (q: string, r: PeppyResponse): PeppyHistoryTurn[] => [
  { role: "user", content: q },
  { role: "assistant", content: [r.summary, ...(r.products.length ? ["Products shown: " + r.products.map(p => p.product.name).join(", ")] : [])].join("\n") },
];

describe("goal-based discovery", () => {
  it.each(["Where should I start?", "What are your best products?", "I'm new to peptides. Where should I start?", "How do I get started?"])(
    "offers wellness goals for %s",
    async q => {
      const { response, meta } = await ask(q);
      expect(meta.directReason).toBe("discovery");
      expect(response.goalChoices).toEqual(GOAL_CHOICES);
      expect(response.discoveryLink?.href).toBe("/products");
    }
  );

  it.each(GOAL_CHOICES.map(g => g.question))("continues with products for %s", async q => {
    const { response, meta } = await ask(q);
    expect(meta.directReason).toBe("discovery");
    expect(response.products.length).toBeGreaterThanOrEqual(2);
    expect(response.products.length).toBeLessThanOrEqual(3);
  });

  it("searches the whole catalog for skin", async () => {
    for (const q of ["What is good for skin?", "Which supplements support skin?", "Do you have anything for skincare?"]) {
      const { response } = await ask(q);
      expect(ids(response), q).toContain("revilab-anti-age-serum-5");
      expect(ids(response), q).toContain("prime-peptide-collagen");
      expect(response.discoveryLink?.href).toBe("/products/goal/skin-hair-beauty");
      expect(response.summary, q).not.toMatch(/\bhair\b/i);
      expect(response.products.every(p => !p.research?.length)).toBe(true);
    }
  });

  it("answers hair and longevity questions from documented purposes", async () => {
    const hair = (await ask("What will help hair growth?")).response;
    expect(ids(hair)).toEqual(["prime-peptide-collagen"]);
    const longevity = (await ask("What's good for longevity?")).response;
    expect(longevity.products.length).toBe(3);
    expect(longevity.summary).toMatch(/no single product has been established/);
  });

  it("narrows options after the follow-up", async () => {
    const q = "What is good for skin?";
    const first = (await ask(q)).response;
    const { response, meta } = await ask("hydration", turn(q, first));
    expect(meta.directReason).toBe("discovery");
    expect(response.summary).toMatch(/^For hydration/);
  });

  it("never shows hidden or out-of-stock products", async () => {
    const stock = new Map(catalog);
    const serum = stock.get("revilab-anti-age-serum-5")!;
    stock.set(serum.id, { ...serum, inStock: false });
    const { response } = await answerPeppy({ message: "What is good for skin?" }, { catalog: stock });
    expect(ids(response)).not.toContain(serum.id);
    for (const g of ["skin", "lungs", "sleep", "energy", "heart", "liver"]) {
      const r = (await ask("What is good for " + g + "?")).response;
      expect(r.products.some(p => isHiddenProduct(p.product))).toBe(false);
      expect(r.research).toEqual([]);
    }
  });

  it.each([
    "How do peptides affect skin cells?",
    "What research supports collagen for skin?",
    "I'm always tired, what can help?",
    "What is good for my thyroid if I have hypothyroidism?",
    "Is Pinealon good for memory?",
  ])("leaves %s to the AI", async q => {
    const { meta } = await ask(q);
    expect(meta.directReason).not.toBe("discovery");
  });
});

describe("routing", () => {
  it.each([
    "What does the liver do?",
    "How do short peptides affect gene expression?",
    "Has Pinealon been studied for oxidative stress?",
    "Can Endoluten help with hypothyroidism?",
    "What's the difference between Cerluten and Pinealon?",
    "What is Endoluten's mechanism?",
    "Does Pinealon influence neurons?",
    "Tell me about Endoluten and melatonin",
  ])("sends %s to the capable model", async q => {
    const { meta } = await ask(q);
    expect(meta.tier).toBe("complex");
  });
});

describe("product presentation", () => {
  it("uses a category link for general and organ science", async () => {
    const general = (await ask("How do short peptides affect gene expression?")).response;
    expect(general.products).toEqual([]);
    expect(general.discoveryLink?.href).toBe("/khavinson-peptides-list");
    const organ = (await ask("What does the liver do?")).response;
    expect(organ.products).toEqual([]);
    expect(organ.discoveryLink?.href).toBe("/products/system/digestion-metabolism");
  });

  it("keeps products discoverable for a medical-context question", async () => {
    const r = (await ask("Can Endoluten help with hypothyroidism?")).response;
    expect(ids(r)).toEqual(["endoluten", "thyreogen"]);
    expect(r.summary).toMatch(/aren't an established treatment for hypothyroidism/);
  });

  it("shows no products for sensitive conditions", async () => {
    for (const q of ["Can Endoluten help with Alzheimer's?", "Does Endoluten treat hypothyroidism?", "What is good for cancer?"]) {
      const r = (await ask(q)).response;
      expect(r.products, q).toEqual([]);
      expect(r.discoveryLink, q).toBeUndefined();
    }
  });

  it("doesn't repeat cards on a follow-up", async () => {
    const q = "What is Pinealon?";
    const first = (await ask(q)).response;
    expect(ids(first)).toContain("pinealon");
    const next = (await ask("And has it been studied in people?", turn(q, first))).response;
    expect(ids(next)).not.toContain("pinealon");
  });
});

describe("attribution and wording", () => {
  it("removes undocumented peptides credited to a product", () => {
    expect(withoutMisattribution("Endoluten contains the AEDG peptide.", all, []).removed).toBe(1);
    expect(withoutMisattribution("Pinealon contains the EDR tripeptide.", all, []).removed).toBe(0);
    expect(withoutMisattribution("Revilab ML 03 includes the EDR peptide.", all, []).removed).toBe(0);
    expect(withoutMisattribution("Endoluten is related to Epitalon rather than the same substance.", all, []).removed).toBe(0);
  });

  it("removes study findings credited to an unstudied product", () => {
    const [study] = pickSources(["pmid:17969590"]);
    expect(withoutMisattribution("Endoluten restores night-time melatonin release [1].", all, [study]).removed).toBe(1);
    expect(withoutMisattribution("In old monkeys, Epitalon restored night-time melatonin release [1].", all, [study]).removed).toBe(0);
  });

  it("rejects efficacy wording on cards", () => {
    expect(isSoundCardCopy("Clinically proven to improve sleep.", catalog.get("endoluten")!)).toBe(false);
    expect(isSoundCardCopy("Natural pineal gland peptide complex.", catalog.get("endoluten")!)).toBe(true);
  });

  it("rewrites internal retrieval language", () => {
    expect(customerWording("The supplied sources do not address this.")).toBe("The research I'm aware of does not address this.");
    expect(customerWording("None of the sources available here mention it.")).not.toMatch(/sources/);
  });
});

describe("citations", () => {
  it("keeps only studies attached to a supported statement", () => {
    const sources = pickSources(["pmid:23691095", "pmid:12937682"]);
    const out = citedSourcesOnly(["Adding Epitalon to human fetal fibroblasts in culture switched on telomerase and lengthened telomeres [2]."], sources);
    expect(out.sources.map(s => s.id)).toEqual(["pmid:12937682"]);
    expect(out.passages[0]).toContain("[1]");
  });

  it("keeps product cards when no study is cited", () => {
    const analysis = analyze({ message: "What is Pinealon?", catalog });
    const draft = composeFallback(analysis, catalog);
    const out = validateLlmAnswer({
      raw: { summary: "Pinealon is a short synthetic peptide associated with the brain.", sourceIds: draft.research.map(s => s.id), products: [] },
      analysis,
      sources: draft.research,
      candidates: llmCandidates(analysis, catalog, draft),
      catalog,
      draft,
    })!;
    expect(out.response.summary).not.toMatch(/\[\d+\]/);
    const science = (out.response.learnMore ?? []).map(s => s.body).join(" ");
    out.response.research.forEach((_s, i) => expect(science).toContain("[" + (i + 1) + "]"));
    expect(ids(out.response)).toContain("pinealon");
  });
});

describe("product discovery presentation", () => {
  const goals = ["skin", "sleep", "stress", "energy", "recovery", "joints", "immune system", "heart", "digestion", "liver", "eyes", "thyroid", "kidneys", "lungs", "women", "men's health", "longevity", "brain health", "hair"];

  it.each(goals)("uses natural language for %s", async g => {
    const { response, meta } = await ask("What is good for " + g + "?");
    expect(meta.directReason).toBe("discovery");
    expect(response.summary).not.toMatch(/manufacturer|designed around/i);
    for (const p of response.products) {
      expect(p.why).not.toMatch(/manufacturer|designed around/i);
      if (p.mechanism) {
        expect(p.mechanism.claim).not.toBe(p.why);
        expect(p.mechanism.scope).toMatch(/finished/);
        expect(p.mechanism.source.id).toMatch(/^pmid:/);
      }
    }
  });

  it("ranks by the customer's specific goal", async () => {
    expect(ids((await ask("What is good for skin?")).response)[0]).toBe("revilab-anti-age-serum-5");
    expect(ids((await ask("What is good for heart?")).response)[0]).toBe("chelohart");
    expect(ids((await ask("What is good for circulation?")).response)[0]).toBe("ventfort");
    expect(ids((await ask("What is good for mood?")).response)[0]).toBe("felicita");
    expect(ids((await ask("What is good for sleep?")).response)[0]).toBe("endoluten");
  });

  it("shows card research only when it relates to the question", async () => {
    const skin = (await ask("What is good for skin?")).response;
    expect(skin.products.find(p => p.product.id === "prime-peptide-collagen")?.mechanism?.source.id).toBe("pmid:33742704");
    expect(skin.products.find(p => p.product.id === "mesotel-beauty")?.mechanism).toBeUndefined();
    const hair = (await ask("What will help hair growth?")).response;
    expect(hair.products[0].mechanism).toBeUndefined();
    const medical = (await ask("Can Endoluten help with hypothyroidism?")).response;
    expect(medical.products.find(p => p.product.id === "endoluten")?.mechanism).toBeUndefined();
  });
});
