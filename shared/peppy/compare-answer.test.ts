import { describe, expect, it } from "vitest";
import { buildCatalog } from "./catalog";
import { answerPeppy } from "./respond";
import { PEPPY_SYSTEM_PROMPT } from "./prompt";
import { parsePeppyBody } from "../../api/_lib/peppy/handler";
import { products } from "../../client/src/data/products";

const catalog = buildCatalog(products as unknown as Parameters<typeof buildCatalog>[0]);

describe("Compare with Pepita — server/engine & prompt safeguards", () => {
  it("addresses ALL 3 brain pilot products (Cerluten, Pinealon, Revilab ML 03), cites research, and returns 3 live cards", async () => {
    const { response } = await answerPeppy(
      {
        message: "Compare ingredients",
        compareProductIds: ["cerluten", "pinealon", "revilab-ml-03"],
      },
      { catalog }
    );

    const fullText = [response.summary, ...response.sections.map(s => s.body)].join(" ");
    expect(fullText).toContain("Cerluten");
    expect(fullText).toContain("Pinealon");
    expect(fullText).toContain("Revilab ML 03");
    expect(fullText).toContain(
      "These formulations differ in composition, and direct comparative research is limited."
    );
    expect(response.products.map(p => p.product.id)).toEqual([
      "cerluten",
      "pinealon",
      "revilab-ml-03",
    ]);
    // Only studies attached to a statement are shown.
    const cited = [response.summary, ...(response.learnMore ?? []).map(s => s.body)].join(" ");
    response.research.forEach((_r, i) => expect(cited).toContain("[" + (i + 1) + "]"));
    expect(response.research.every(r => r.url.startsWith("https://pubmed.ncbi.nlm.nih.gov/"))).toBe(
      true
    );
  });

  it("falls back cleanly to deterministic compare answer when LLM omits a selected product or throws", async () => {
    const { response: omittedFallback, meta: meta1 } = await answerPeppy(
      {
        message: "Compare these brain formulas",
        compareProductIds: ["cerluten", "pinealon", "revilab-ml-03"],
      },
      {
        catalog,
        callLlm: async () =>
          JSON.stringify({
            summary: "Cerluten and Revilab ML 03 differ in composition.",
            sections: [],
            sourceIds: [],
            productIds: ["cerluten", "revilab-ml-03"],
            followUps: [],
            suggestions: [],
          }),
      }
    );
    expect(meta1.llm).toBe("invalid");
    expect(omittedFallback.summary).toContain("Pinealon");

    const { response: errorFallback, meta: meta2 } = await answerPeppy(
      {
        message: "Compare package cost",
        compareProductIds: ["cerluten", "pinealon", "revilab-ml-03"],
      },
      {
        catalog,
        callLlm: async () => {
          throw new Error("Upstream model unavailable");
        },
      }
    );
    expect(meta2.llm).toBe("error");
    expect(errorFallback.summary).toContain("Cerluten");
    expect(errorFallback.summary).toContain("Pinealon");
    expect(errorFallback.summary).toContain("Revilab ML 03");
  });

  it("preserves medical-query safeguards even when compareProductIds are supplied", async () => {
    const { response } = await answerPeppy(
      {
        message: "Which peptide should my mother take for Alzheimer's disease?",
        compareProductIds: ["cerluten", "pinealon", "revilab-ml-03"],
      },
      { catalog }
    );
    expect(response.summary).not.toMatch(/treats|cures|reverses Alzheimer/i);
  });

  it("parses and sanitizes compareProductIds in /api/peppy request body", () => {
    const parsed = parsePeppyBody({
      message: "Compare ingredients",
      compareProductIds: ["cerluten", "indosine", "pinealon", "revilab-ml-03", "endoluten"],
    });
    expect("error" in parsed).toBe(false);
    if (!("error" in parsed)) {
      expect(parsed.compareProductIds).toEqual(["cerluten", "pinealon", "revilab-ml-03"]);
    }
  });

  it("includes Julia's conversational rules and preferred scientific wording without unverified 'ongoing' claims", () => {
    expect(PEPPY_SYSTEM_PROMPT).toContain("about 30–70 words");
    expect(PEPPY_SYSTEM_PROMPT).toContain("Ask at most ONE clarifying question at a time");
    expect(PEPPY_SYSTEM_PROMPT).not.toContain("Research into this formulation is ongoing.");
    expect(PEPPY_SYSTEM_PROMPT).toContain("Do not claim that research is ongoing unless that is verified.");
    expect(PEPPY_SYSTEM_PROMPT).toContain(
      "Most available research examines the associated peptide rather than this exact oral formulation."
    );
    expect(PEPPY_SYSTEM_PROMPT).toContain(
      "These formulations differ in composition, and direct comparative research is limited."
    );
    expect(PEPPY_SYSTEM_PROMPT).toContain("Research has examined this peptide in laboratory models.");
    expect(PEPPY_SYSTEM_PROMPT).toContain(
      "The available studies do not establish whether combining these formulations offers additional benefits."
    );
    expect(PEPPY_SYSTEM_PROMPT).toContain(
      "Like other dietary supplements, it is not subject to FDA premarket approval for effectiveness."
    );
  });
});
