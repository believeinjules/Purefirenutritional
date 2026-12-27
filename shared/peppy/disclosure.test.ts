import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { analyzeCompareOverlap, buildCompareRecord, buildPepitasTake } from "../compare";
import { buildCatalog } from "./catalog";
import { resolveCitations } from "./citations";
import { answerSentences, answerWordCount, discloseAnswer, questionDepth } from "./disclosure";
import { answerPeppy } from "./respond";

const catalog = buildCatalog(products as never);
const ask = async (message: string) => (await answerPeppy({ message }, { catalog })).response;

describe("Pepita progressive disclosure", () => {
  it("matches depth to the question", () => {
    expect(questionDepth("What is Pinealon?")).toBe("simple");
    expect(questionDepth("How do peptide bioregulators work?")).toBe("standard");
    expect(questionDepth("Explain in detail how peptides regulate gene expression")).toBe("detailed");
    expect(questionDepth("Can I take Pinealon and Cerluten together?", { products: 2 })).toBe("complex");
  });

  it("answers a simple product question directly with one cited finding", async () => {
    const r = await ask("What is Pinealon?");
    expect(r.depth).toBe("simple");
    expect(r.summary).toMatch(/^Pinealon is a short synthetic peptide developed to support brain health\. It consists of three amino acids/);
    expect(r.summary).toContain("Most of this evidence comes from laboratory research.");
    expect(r.summary).not.toMatch(/The research so far is on its ingredient/);
    expect(answerWordCount(r.summary)).toBeLessThanOrEqual(80);
    const cites = resolveCitations(r.summary, r.research).filter(s => s.type === "citation");
    expect(cites).toHaveLength(1);
    expect(cites[0].type === "citation" && cites[0].source.id).toBe("pmid:39518916");
    expect(r.learnMore?.length).toBeGreaterThan(0);
  });

  it("keeps built-in product answers short and complete", async () => {
    for (const p of catalog.values()) {
      const r = await ask(`What is ${p.name}?`);
      expect(r.summary, p.id).not.toMatch(/…/);
      expect(r.summary, p.id).not.toContain(`${p.name} — ${p.name}`);
      expect(answerWordCount(r.summary), p.id).toBeLessThanOrEqual(90);
    }
  });

  it("explains the mechanism when asked how peptides work, and expands on request", async () => {
    const how = await ask("How do peptide bioregulators work?");
    expect(how.topics[0]).toBe("bioregulators");
    expect(resolveCitations(how.summary, how.research).filter(s => s.type === "citation").length).toBe(1);
    expect(how.learnMore?.some(s => s.body.includes("PEPT1"))).toBe(true);
    const detail = await ask("Explain in detail how peptides regulate gene expression");
    expect(detail.depth).toBe("detailed");
    expect(answerWordCount(detail.summary)).toBeGreaterThan(answerWordCount(how.summary));
  });

  it("answers price, safety and FDA questions directly", async () => {
    expect((await ask("How much does Pinealon cost?")).summary).toMatch(/^Pinealon starts at \$/);
    expect((await ask("Is Pinealon safe?")).summary).toMatch(/safety studies/);
    expect((await ask("Are these FDA approved?")).summary).toMatch(/FDA premarket approval/);
    expect((await ask("Is there research on Pinealon?")).summary).toMatch(/^Pinealon /);
  });

  it("moves only whole overflow sentences and keeps safety visible", () => {
    const filler = Array.from({ length: 12 }, (_, i) => `Sentence number ${i} describes another related mechanism in some detail.`).join(" ");
    const text = `${filler} Stop taking it and seek care if a rash appears.`;
    const out = discloseAnswer(text, "simple");
    const shown = out.visible.join(" ");
    expect(shown).toMatch(/^Sentence number 0/);
    expect(shown).toContain("Stop taking it and seek care if a rash appears.");
    expect(out.overflow).toMatch(/^Sentence number \d+ describes/);
    expect(out.overflow.endsWith(".")).toBe(true);
    expect(discloseAnswer(text, "complete").overflow).toBe("");
  });

  it("shows dosing and shipping answers in full", async () => {
    expect((await ask("How often should I take Revilab ML 03?")).depth).toBe("complete");
    expect((await ask("Do you ship to the UK?")).depth).toBe("complete");
  });

  it("keeps Pepita's Take to two to four sentences", () => {
    const rec = (id: string) => buildCompareRecord({ id, name: catalog.get(id)!.name, ingredients: catalog.get(id)!.ingredients });
    const sets = [
      ["cerluten", "pinealon"],
      ["cerluten", "pinealon", "revilab-ml-03"],
      ["sigumir", "cartalax"],
      ["endoluten", "pinealon"],
      ["revilab-ml-01", "revilab-ml-03"],
      ["vladonix", "cerluten"],
      ["pinealon", "revilab-ml-03"],
    ];
    for (const ids of sets) {
      const records = ids.map(rec);
      const take = buildPepitasTake(records, analyzeCompareOverlap(records), { includeInlineLinks: true });
      const n = answerSentences(take).length;
      expect(n, take).toBeGreaterThanOrEqual(2);
      expect(n, take).toBeLessThanOrEqual(4);
      for (const r of records) expect(take).toContain(r.name);
    }
    const pair = ["revilab-ml-01", "revilab-ml-03"].map(rec);
    expect(buildPepitasTake(pair, analyzeCompareOverlap(pair))).not.toMatch(/naturally derived/);
    const serum = ["revilab-anti-age-serum-5", "mesotel"].map(rec);
    expect(buildPepitasTake(serum, analyzeCompareOverlap(serum))).not.toMatch(/topical function|choline-based function/);
  });
});
