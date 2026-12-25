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

  it("2. Which one would you recommend? (qualified preference without clinical superiority)", () => {
    const take = buildPepitasTake(brainPair, pairOverlap);
    expect(take).toMatch(/Pinealon/i);
    expect(take).toMatch(/Cerluten/i);
    expect(take).toMatch(/prefer|lean toward|worth exploring/i);
    expect(take).not.toMatch(/clinically superior|proven more effective|better efficacy/i);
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
    expect(priority).toBe("simplicity");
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
    expect(take).toMatch(/individual peptides|finished oral|randomized human trials/i);
    expect(take).not.toMatch(/research into this formulation is ongoing/i);
  });

  it("7. Is the more expensive one necessarily better?", () => {
    const priority = extractComparePriority("Is the more expensive one necessarily better?");
    expect(priority).toBe("budget");
    const take = buildPepitasTake(brainRecords, brainOverlap, { priority });
    expect(take).toMatch(/doesn't automatically|simpler/i);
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
    expect(priority).toBe("budget");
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
    expect(PEPPY_SYSTEM_PROMPT).toContain("CITATION-TO-STATEMENT ACCURACY");
    expect(PEPPY_SYSTEM_PROMPT).toContain("Do not claim that research is ongoing unless that is verified.");
    expect(PEPPY_SYSTEM_PROMPT).not.toContain('"Research into this formulation is ongoing."');
  });
});
