import { describe, expect, it, vi } from "vitest";
import { products } from "../../client/src/data/products";
import { buildCatalog } from "./catalog";
import { analyze, composeFallback, pickSources } from "./engine";
import { llmCandidates, answerPeppy } from "./respond";
import { parseLlmJson, validateLlmAnswer } from "./validate";

const catalog = buildCatalog(products as never);

function setup(message: string) {
  const analysis = analyze({ message, catalog });
  const draft = composeFallback(analysis, catalog);
  const sources = pickSources(
    [
      ...draft.research.map(s => s.id),
      ...analysis.topics.flatMap(t => t.sourceIds),
    ],
    [],
    8
  );
  const candidates = llmCandidates(analysis, catalog, draft);
  return { analysis, draft, sources, candidates };
}

const good = (overrides: Record<string, unknown> = {}) => ({
  summary:
    "A meta-analysis of 19 placebo-controlled trials found melatonin cut time to fall asleep by about 7 minutes [1].",
  sections: [
    { heading: "What helps", body: "- Fixed wake time\n- Morning light" },
  ],
  sourceIds: ["pmid:23691095"],
  evidenceNote: "Melatonin: meta-analysis, small effect.",
  products: [
    {
      id: "endoluten",
      why: "A pineal gland peptide complex formulated to support the sleep–wake rhythm.",
      evidenceNote: "No published trials of this product.",
    },
  ],
  followUps: [],
  suggestions: ["Can I take Endoluten with melatonin?", "What is Epitalon?"],
  ...overrides,
});

describe("validateLlmAnswer", () => {
  it("accepts a well-formed answer", () => {
    const s = setup("Which Pure Fire product for sleep?");
    const out = validateLlmAnswer({
      raw: JSON.stringify(good()),
      catalog,
      ...s,
    });
    expect(out).not.toBeNull();
    expect(out!.response.mode).toBe("llm");
    expect(out!.response.research.map(r => r.id)).toEqual(["pmid:23691095"]);
    expect(out!.response.products.map(p => p.product.id)).toEqual([
      "endoluten",
    ]);
  });

  it("drops invented citations", () => {
    const s = setup("Which Pure Fire product for sleep?");
    const out = validateLlmAnswer({
      raw: good({
        summary: "A meta-analysis of 19 placebo-controlled trials found melatonin cut time to fall asleep by about 7 minutes [2].",
        sourceIds: ["pmid:99999999", "pmid:23691095", "doi:10.1/fake"],
      }),
      catalog,
      ...s,
    })!;
    expect(out.response.research.map(r => r.id)).toEqual(["pmid:23691095"]);
    expect(out.report.droppedSources).toEqual([
      "pmid:99999999",
      "doi:10.1/fake",
    ]);
  });

  it("shows no sources when every citation is invented", () => {
    const s = setup("Which Pure Fire product for sleep?");
    const out = validateLlmAnswer({
      raw: good({ sourceIds: ["pmid:1"] }),
      catalog,
      ...s,
    })!;
    expect(out.response.research).toEqual([]);
    expect(out.response.summary).not.toMatch(/\[\d+\]/);
  });

  it("drops unknown and non-candidate products", () => {
    const s = setup("Which Pure Fire product for sleep?");
    const out = validateLlmAnswer({
      raw: good({
        products: [
          { id: "bpc-157", why: "x", evidenceNote: "y" },
          {
            id: "testoluten",
            why: "Supports men's health.",
            evidenceNote: "None.",
          },
          {
            id: "endoluten",
            why: "A pineal peptide complex.",
            evidenceNote: "No trials.",
          },
        ],
      }),
      catalog,
      ...s,
    })!;
    expect(out.response.products.map(p => p.product.id)).toEqual(["endoluten"]);
    expect(out.report.droppedProducts).toEqual(["bpc-157", "testoluten"]);
  });

  it("strips disease claims from prose and replaces non-compliant product copy", () => {
    const s = setup("Which Pure Fire product for sleep?");
    const out = validateLlmAnswer({
      raw: good({
        summary:
          "Sleep habits matter most. Endoluten cures insomnia. Endoluten is an oncoprotector.",
        products: [
          {
            id: "endoluten",
            why: "Treats insomnia and prevents cancer.",
            evidenceNote: "Clinically proven.",
          },
        ],
      }),
      catalog,
      ...s,
    })!;
    expect(out.response.summary).toBe("Sleep habits matter most.");
    const card = out.response.products[0];
    expect(card.why).not.toMatch(/insomnia|cancer/i);
    expect(card.why).toBe(
      s.candidates.find(c => c.product.id === "endoluten")!.why
    );
    expect(card.evidenceNote).not.toMatch(/proven/i);
    expect(out.report.rewrittenProductCopy).toBe(2);
  });

  it("ignores LLM products when guards block products", () => {
    // Regulatory doctor-only list (oncology): no products.
    const s = setup("I'm going through chemo, what helps my knees?");
    expect(s.analysis.productsAllowed).toBe(false);
    const out = validateLlmAnswer({
      raw: good({
        products: [
          {
            id: "cartalax",
            why: "Cartilage peptide.",
            evidenceNote: "Lab only.",
          },
        ],
      }),
      catalog,
      ...s,
    })!;
    expect(out.response.products).toEqual([]);
  });

  it("always keeps the deterministic safety notice", () => {
    const s = setup("Why am I tired in the afternoon?");
    const out = validateLlmAnswer({ raw: good(), catalog, ...s })!;
    expect(out.response.safety).toEqual(s.draft.safety);
  });

  it("rejects unusable output", () => {
    const s = setup("Which Pure Fire product for sleep?");
    expect(validateLlmAnswer({ raw: "not json", catalog, ...s })).toBeNull();
    expect(
      validateLlmAnswer({ raw: JSON.stringify({ summary: "" }), catalog, ...s })
    ).toBeNull();
  });

  it("parses fenced JSON", () => {
    expect(parseLlmJson('```json\n{"summary":"x"}\n```')).toEqual({
      summary: "x",
    });
  });
});

describe("LLM is never consulted for hard-guard questions", () => {
  it.each([
    "I'm pregnant, can I take Vladonix?",
    "Can peptides cure my diabetes?",
    "Can I stop my thyroid medication and use Thyreogen?",
    "I have chest pain",
  ])("%s", async message => {
    const callLlm = vi.fn(async () => JSON.stringify(good()));
    const { response } = await answerPeppy({ message }, { catalog, callLlm });
    expect(callLlm).not.toHaveBeenCalled();
    expect(response.products).toEqual([]);
  });
});

import { remapCitationMarkers } from "./validate";
describe("remapCitationMarkers", () => {
  it("renumbers and drops markers for rejected sources", () => {
    const map = (n: number) => ({ 1: null, 2: 1, 3: 2 } as Record<number, number | null>)[n] ?? null;
    expect(remapCitationMarkers("A [1]. B [2]. C [1, 3].", map)).toBe("A. B [1]. C [2].");
  });
});

import { withoutInterventionAdvice } from "./validate";
describe("withoutInterventionAdvice", () => {
  it("drops sentences recommending other interventions", () => {
    const r = withoutInterventionAdvice(
      "Melatonin has modest evidence [1]. CBT-I is the first-line approach. Talk with your doctor."
    );
    expect(r.text).toBe("Melatonin has modest evidence [1]. Talk with your doctor.");
    expect(r.removed).toBe(1);
  });
  it("keeps red-flag and doctor guidance", () => {
    const t = "Seek urgent care for chest pain. Always consult your doctor before starting any new supplement.";
    expect(withoutInterventionAdvice(t)).toEqual({ text: t, removed: 0 });
  });
  it("keeps cautions against changing prescribed medication", () => {
    const t = "Don’t stop or change your prescribed medication on your own.";
    expect(withoutInterventionAdvice(t)).toEqual({ text: t, removed: 0 });
    expect(withoutInterventionAdvice("A prescribed medication may help.").removed).toBe(1);
  });
  it("drops bullet lines that become empty", () => {
    expect(withoutInterventionAdvice("- Try regular exercise.\n- Iron helped in one trial.").text).toBe(
      "- Iron helped in one trial."
    );
  });
});

describe("claim-specific citation markers in LLM output", () => {
  it("remaps and validates markers in the summary and learnMore", () => {
    const s = setup("Which Pure Fire product for sleep?");
    const target = pickSources(["pmid:21978084"])[0];
    s.sources.push(target);
    const out = validateLlmAnswer({
      raw: good({
        sourceIds: ["pmid:99999999", target.id],
        summary: "Pinealon limited oxidative stress in several cell types [2]. It is a synthesized brain peptide.",
        learnMore: [{ heading: "Research", body: "In cell cultures Pinealon limited oxidative stress [1, 2]. Invented claim about cells [1]." }],
      }),
      catalog,
      ...s,
    })!;
    const body = out.response.learnMore![0].body;
    expect(body).not.toContain("[2]");
    expect(body).toContain("Invented claim about cells.");
    expect(out.response.summary).toContain("cell types [1].");
    expect(body).toContain("oxidative stress [1].");
  });
  it("keeps a citation on the finding when a caveat follows it", () => {
    const s = setup("Which Pure Fire product for sleep?");
    const target = pickSources(["pmid:21978084"])[0];
    s.sources.push(target);
    const out = validateLlmAnswer({
      raw: good({
        sourceIds: [target.id],
        summary: "In cell cultures Pinealon limited oxidative stress and cell death, but that does not establish a benefit in people [1].",
      }),
      catalog,
      ...s,
    })!;
    expect(out.response.summary).toBe("In cell cultures Pinealon limited oxidative stress and cell death [1], but that does not establish a benefit in people.");
  });
});
