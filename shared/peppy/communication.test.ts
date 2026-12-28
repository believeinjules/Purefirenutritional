import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { analyzeCompareOverlap, buildCompareRecord, buildPepitasTake } from "../compare";
import { buildCatalog } from "./catalog";
import { resolveCitations } from "./citations";
import { asksForRecommendation, cardRelevance, meaningfulScience, readerLevel, withoutPersonalPreference } from "./communication";
import { TOPIC_EDUCATION, citeEducation, educationSources } from "./education";
import { pickSources } from "./engine";
import { PEPPY_SYSTEM_PROMPT } from "./prompt";
import { answerPeppy } from "./respond";
import { TOPICS } from "./topics";

const catalog = buildCatalog(products as never);
const ask = async (message: string) => (await answerPeppy({ message }, { catalog })).response;
const PINEAL_THYROID_Q = "What is the relationship between the pineal gland and thyroid function?";

describe("Pepita communication style", () => {
  it("separates discovery from explicit recommendations", () => {
    expect(asksForRecommendation(PINEAL_THYROID_Q)).toBe(false);
    expect(asksForRecommendation("What is Pinealon good for?")).toBe(false);
    expect(asksForRecommendation("Does the research suggest peptides work?")).toBe(false);
    expect(asksForRecommendation("What products do you recommend for brain health?")).toBe(true);
    expect(asksForRecommendation("I'm always tired, what should I take?")).toBe(true);
    expect(asksForRecommendation("liver support")).toBe(true);
  });

  it("explains the pineal–thyroid relationship and shows related products", async () => {
    const r = await ask(PINEAL_THYROID_Q);
    expect(r.productIntent).toBe("discovery");
    expect(r.summary).toMatch(/pineal gland/);
    expect(r.summary).toMatch(/thyroid/);
    expect(r.summary).not.toMatch(/Endoluten|Thyreogen|you should/i);
    expect(r.products.map(p => p.product.id)).toEqual(["endoluten", "thyreogen"]);
    expect(r.products.every(p => p.why.length > 0)).toBe(true);
    const cites = resolveCitations(r.summary, r.research).filter(s => s.type === "citation");
    expect(cites.map(c => c.type === "citation" && c.source.id)).toEqual(["pmid:12019356"]);
  });

  it("recommends products when explicitly asked", async () => {
    const r = await ask("What products do you recommend for brain health?");
    expect(r.productIntent).toBe("discovery");
    expect(r.products.map(p => p.product.id)).toContain("cerluten");
    const s = await ask("I want liver support");
    expect(s.productIntent).toBe("recommendation");
    expect(s.summary).toMatch(/Svetinorm/);
  });

  it("keeps topic discovery answers educational with cited evidence", async () => {
    for (const [id, e] of Object.entries(TOPIC_EDUCATION)) {
      const topic = TOPICS.find(t => t.id === id);
      if (!topic) continue;
      const sources = pickSources(topic.sourceIds, []);
      for (const text of [e.evidence, e.advanced ?? ""]) {
        expect((citeEducation(text, sources).match(/\[\d+\]/g) ?? []).length, id).toBe(educationSources(text).length);
      }
    }
    const r = await ask("What is the thyroid?");
    expect(r.productIntent).toBe("discovery");
    expect(r.summary).toMatch(/^The thyroid is a gland/);
    expect(r.products).toEqual([]);
    expect(r.discoveryLink?.href).toBe("/products/system/hormonal-reproductive-health");
  });

  it("answers yes to an offered science follow-up", async () => {
    const first = await ask("What is the thyroid?");
    expect(first.followUps[0]).toMatch(/research says about thyroid peptides/);
    const { response } = await answerPeppy(
      { message: "yes", history: [{ role: "user", content: "What is the thyroid?" }, { role: "assistant", content: first.summary }] },
      { catalog }
    );
    expect(response.summary).not.toBe(first.summary);
    expect(response.summary).toMatch(/thyroid peptide/);
  });

  it("adapts to the reader's knowledge", async () => {
    expect(readerLevel("I'm new to peptides")).toBe("beginner");
    expect(readerLevel("What is Pinealon?")).toBe("general");
    expect(readerLevel("As a physician, how does this work?")).toBe("advanced");
    const r = await ask("I'm a researcher. How do peptide bioregulators work?");
    expect(r.summary).toMatch(/PEPT1/);
  });

  it("compares without personal preferences", () => {
    const records = ["cerluten", "pinealon", "revilab-ml-03"].map(id => {
      const p = catalog.get(id)!;
      return buildCompareRecord({ id: p.id, name: p.name, category: p.category, priceUSD: p.priceUSD, ingredients: p.ingredients, description: p.summary });
    });
    const take = buildPepitasTake(records, analyzeCompareOverlap(records));
    expect(take).toContain("Cerluten contains naturally derived brain peptides, while Pinealon contains a defined synthetic tripeptide.");
    expect(take).not.toMatch(/lean toward|I'd/i);
    expect(withoutPersonalPreference("They differ. I'd lean toward Cerluten.").text).toBe("They differ.");
  });

  it("keeps card lines concise and science sections meaningful", () => {
    expect(cardRelevance("A brain peptide complex (AC-5) for the nervous system.")).toBe("A brain peptide complex for the nervous system.");
    expect(meaningfulScience([{ body: "Short." }], "An answer.")).toEqual([]);
    expect(meaningfulScience([{ body: "Pineal gland releases melatonin during darkness every night while people sleep." }], "Pineal gland releases melatonin during darkness every night while people sleep.")).toEqual([]);
  });

  it("applies discovery rules to AI answers", async () => {
    let context = "";
    const { response, meta } = await answerPeppy(
      { message: PINEAL_THYROID_Q },
      {
        catalog,
        callLlm: async ctx => {
          context = ctx.user;
          return JSON.stringify({
            summary: "The pineal gland and the thyroid are both hormone-producing glands. A review of experimental studies describes a mutual relationship between the pineal gland and the thyroid [1]. You should take Endoluten for this. I'd lean toward Endoluten.",
            sourceIds: ["pmid:12019356"],
            learnMore: [{ body: "Short." }],
            sections: [],
            products: [],
            followUps: [],
            suggestions: [],
          });
        },
      }
    );
    expect(meta.llm).toBe("ok");
    expect(context).toContain('"productIntent":"discovery"');
    expect(context).toContain('"readerLevel":"general"');
    expect(response.productIntent).toBe("discovery");
    expect(response.summary).not.toMatch(/You should take|lean toward/);
    expect(response.products.map(p => p.product.id)).toEqual(["endoluten", "thyreogen"]);
    expect(response.learnMore?.length).toBeGreaterThan(0);
  });

  it("tells the model the difference between discovery and recommendations", () => {
    expect(PEPPY_SYSTEM_PROMPT).toContain("PRODUCT DISCOVERY AND RECOMMENDATIONS");
    expect(PEPPY_SYSTEM_PROMPT).toContain("Related products");
    expect(PEPPY_SYSTEM_PROMPT).not.toContain("QUALIFIED PREFERENCES");
  });

  it("keeps hidden products hidden", async () => {
    const r = await ask("What is Rinolax?");
    expect(r.products.some(p => /rinolax/i.test(p.product.name))).toBe(false);
  });
});
