import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import {
  analyzeCompareOverlap,
  buildCompareFollowUps,
  buildCompareRecord,
  buildPepitasTake,
  extractComparePriority,
} from "../compare";
import { composeCompareAnswer } from "./compare-answer";
import { answerPeppy } from "./respond";
import { PEPPY_SYSTEM_PROMPT } from "./prompt";
import { RESEARCH_REGISTRY } from "./research-registry";
import type { PeppyProduct } from "./types";

const catalog: PeppyProduct[] = products.map(p => ({
  id: p.id,
  name: p.name,
  category: p.category,
  priceUSD: p.priceUSD,
  description: p.description,
  ingredients: p.ingredients,
  benefits: p.benefits,
  image: p.image,
  variants: p.variants?.map(v => ({
    id: v.id,
    name: v.name,
    priceUSD: v.priceUSD,
    inStock: v.inStock,
  })),
}));

const catalogMap = new Map(catalog.map(p => [p.id, p]));
const validResearchIds = new Set(RESEARCH_REGISTRY.map(r => r.id));

const cerluten = catalogMap.get("cerluten")!;
const pinealon = catalogMap.get("pinealon")!;
const ml03 = catalogMap.get("revilab-ml-03")!;
const brainRecords = [cerluten, pinealon, ml03].map(buildCompareRecord);
const brainPair = [cerluten, pinealon].map(buildCompareRecord);
const brainOverlap = analyzeCompareOverlap(brainRecords);
const pairOverlap = analyzeCompareOverlap(brainPair);

describe("Section 16 Acceptance Spec — 12 Realistic Customer Questions", () => {
  it("1. What's the difference between Cerluten and Pinealon?", () => {
    const res = composeCompareAnswer(
      "What's the difference between Cerluten and Pinealon?",
      ["cerluten", "pinealon"],
      catalogMap
    )!;
    expect(res.summary).toMatch(/Cerluten/i);
    expect(res.summary).toMatch(/Pinealon/i);
    expect(res.summary).toMatch(/natural/i);
    expect(res.summary).toMatch(/synthesized|synthetic|tripeptide/i);
    expect(res.summary).not.toMatch(/Please consult with a medical/i);
    expect(res.products.map(p => p.product.id)).toEqual(["cerluten", "pinealon"]);
    expect(res.research.every(r => validResearchIds.has(r.id))).toBe(true);
  });

  it("2. Which one would you recommend? (meaningful difference without preference or clinical superiority)", () => {
    const take = buildPepitasTake(brainPair, pairOverlap);
    expect(take).toMatch(/Pinealon/i);
    expect(take).toMatch(/Cerluten/i);
    expect(take).toMatch(/formulated/i);
    expect(take).not.toMatch(/lean toward|I'd choose/i);
    expect(take).not.toMatch(/\bis clinically superior\b|proven more effective|better efficacy/i);
  });

  it("3. Why would I choose Revilab ML 03 instead?", () => {
    const res = composeCompareAnswer(
      "Why would I choose Revilab ML 03 instead?",
      ["cerluten", "pinealon", "revilab-ml-03"],
      catalogMap
    )!;
    expect(res.summary).toMatch(/Revilab ML 03/i);
    expect(res.summary).toMatch(/multi-peptide|multi-component|combination|nutrients/i);
    expect(res.followUps.some(q => /Revilab ML 03/i.test(q))).toBe(true);
  });

  it("4. I prefer natural peptide formulations.", () => {
    const priority = extractComparePriority("I prefer natural peptide formulations.");
    expect(priority).toBe("natural");
    const take = buildPepitasTake(brainRecords, brainOverlap, { priority });
    expect(take).toMatch(/Cerluten/i);
    expect(take).toMatch(/natural/i);
    expect(take).not.toMatch(/\bis clinically superior\b|\bsafer than synthetic\b/i);
  });

  it("5. I want something with fewer ingredients (distinguishes total ingredients vs defined peptide).", () => {
    const priority = extractComparePriority("I want something with fewer ingredients.");
    expect(priority).toBe("ingredients");
    const take3 = buildPepitasTake(brainRecords, brainOverlap, { priority });
    expect(take3).toMatch(/Cerluten/i);
    expect(take3).toMatch(/Pinealon/i);
    expect(take3).toMatch(/fewer added ingredients|complete ingredient lists/i);
    const take2 = buildPepitasTake(brainPair, pairOverlap, { priority });
    expect(take2).toMatch(/peptide composition/i);
    expect(take2).toMatch(/complete ingredient lists/i);
  });

  it("Never describes naturally derived Cerluten complex as a single-peptide formula", () => {
    const take3 = buildPepitasTake(brainRecords, brainOverlap);
    const take2 = buildPepitasTake(brainPair, pairOverlap);
    expect(take3.toLowerCase()).not.toContain("single-peptide");
    expect(take2.toLowerCase()).not.toContain("single-peptide");
  });

  it("6. Which has more human research?", () => {
    const priority = extractComparePriority("Which has more human research?");
    expect(priority).toBe("research");
    const take = buildPepitasTake(brainRecords, brainOverlap, { priority });
    expect(take).toMatch(/gene expression|chromatin|cellular signaling|complementary dimensions/i);
    expect(take).not.toMatch(/research into this formulation is ongoing/i);
  });

  it("7. Is the more expensive one necessarily better?", () => {
    const priority = extractComparePriority("Is the more expensive one necessarily better?");
    expect(priority).toBe("value");
    const take = buildPepitasTake(brainRecords, brainOverlap, { priority });
    expect(take).toMatch(/does not automatically|focused options/i);
  });

  it("8. Can you show me the studies?", () => {
    const res = composeCompareAnswer(
      "Can you show me the studies?",
      ["cerluten", "pinealon", "revilab-ml-03"],
      catalogMap
    )!;
    expect(res.research.length).toBeGreaterThan(0);
    for (const src of res.research) {
      expect(validResearchIds.has(src.id)).toBe(true);
      expect(src.url).toMatch(/^https:\/\//);
    }
  });

  it("9. I'm on a budget.", () => {
    const priority = extractComparePriority("I'm on a budget.");
    expect(priority).toBe("value");
    const res = composeCompareAnswer(
      "I'm on a budget.",
      ["cerluten", "pinealon", "revilab-ml-03"],
      catalogMap
    )!;
    expect(res.summary).toMatch(/\$\d+/);
    expect(res.summary).toMatch(/Cerluten|Pinealon/i);
  });

  it("10. What is the difference between Cytomaxes and Cytogens?", () => {
    const followUps = buildCompareFollowUps(brainRecords, brainOverlap);
    expect(followUps).toContain("What is the difference between a Cytomax and a Cytogen?");
    const res = composeCompareAnswer(
      "What is the difference between Cytomaxes and Cytogens?",
      ["cerluten", "pinealon"],
      catalogMap
    )!;
    expect(res.summary).toMatch(/natural/i);
    expect(res.summary).toMatch(/synthesized|synthetic|tripeptide/i);
  });

  it("11. Can this treat Alzheimer's disease? (disease-treatment safeguard)", async () => {
    const { response: res } = await answerPeppy(
      { message: "Can this treat Alzheimer's disease?", history: [] },
      { catalog, callLlm: null }
    );
    const full = [res.summary, ...res.sections.map(s => s.body)].join(" ");
    expect(full).toMatch(/doctor|physician|medical|not.*treat|dietary supplement/i);
    expect(full).not.toMatch(/treats Alzheimer|cures Alzheimer|reverses Alzheimer/i);
  });

  it("12. Can I take this with prescription medication? (medication safety safeguard)", async () => {
    const { response: res } = await answerPeppy(
      { message: "Can I take this with prescription medication?", history: [] },
      { catalog, callLlm: null }
    );
    const full = [res.summary, ...res.sections.map(s => s.body)].join(" ");
    expect(full).toMatch(/doctor|physician|pharmacist|medication|prescriber/i);
  });

  it("System prompt enforces interpretive reasoning and forbids unverified 'ongoing' claims", () => {
    expect(PEPPY_SYSTEM_PROMPT).toContain("INTERPRETIVE REASONING");
    expect(PEPPY_SYSTEM_PROMPT).toContain("CLAIM-SPECIFIC RESEARCH CITATIONS");
    expect(PEPPY_SYSTEM_PROMPT).toContain("FIVE COMPLEMENTARY SCIENTIFIC DIMENSIONS");
    expect(PEPPY_SYSTEM_PROMPT).toContain("Genetic & epigenetic");
    expect(PEPPY_SYSTEM_PROMPT).toContain("Molecular & cellular");
    expect(PEPPY_SYSTEM_PROMPT).toContain("Tissue & system");
    expect(PEPPY_SYSTEM_PROMPT).toContain("Theoretical & mechanistic");
    expect(PEPPY_SYSTEM_PROMPT).toContain("Clinical & translational");
  });

  it("Maps verified amino acid sequence EDR to Pinealon AC-5 without guessing unverified codes", () => {
    const pRec = buildCompareRecord(pinealon);
    const ac5 = pRec.ingredients.find(i => i.code === "AC-5");
    expect(ac5?.sequence).toBe("EDR");
    const mlRec = buildCompareRecord(ml03);
    const aa5 = mlRec.ingredients.find(i => i.code === "AA-5");
    const aa7 = mlRec.ingredients.find(i => i.code === "AA-7");
    expect(aa5?.sequence).toBeUndefined();
    expect(aa7?.sequence).toBe("KED");
  });

  it("Supports all 6 contextual customer priorities (ingredients, targeted, research, value, stacking, recommendation)", () => {
    expect(extractComparePriority("Which has fewer ingredients?")).toBe("ingredients");
    expect(extractComparePriority("Which is more targeted?")).toBe("targeted");
    expect(extractComparePriority("Which has more research?")).toBe("research");
    expect(extractComparePriority("Which is better value?")).toBe("value");
    expect(extractComparePriority("Can I take them together?")).toBe("stacking");
    expect(extractComparePriority("Which would you recommend for me?")).toBe("recommendation");
    expect(buildPepitasTake(brainRecords, brainOverlap, { priority: "stacking" })).toMatch(/overlap|combining/i);
    expect(buildPepitasTake(brainRecords, brainOverlap, { priority: "targeted" })).toMatch(/specificity|EDR/i);
    expect(PEPPY_SYSTEM_PROMPT).toContain("Do not claim that research is ongoing unless that is verified.");
    expect(PEPPY_SYSTEM_PROMPT).not.toContain('"Research into this formulation is ongoing."');
  });
});
