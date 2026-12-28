import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { buildCatalog } from "./catalog";
import { answerPeppy } from "./respond";
import { withoutUnknownReferences } from "./validate";

const catalog = buildCatalog(products as never);
const reply = (summary: string) => async () => JSON.stringify({ summary, sourceIds: [], products: [], followUps: [], suggestions: [] });

describe("live AI answers keep curated safeguards", () => {
  it("keeps the selected comparison products", async () => {
    const { response, meta } = await answerPeppy(
      { message: "What is the main difference between these?", compareProductIds: ["cerluten", "pinealon"] },
      { catalog, callLlm: reply("Cerluten is a natural brain peptide complex, while Pinealon is a defined synthetic tripeptide.") }
    );
    expect(meta.llm).toBe("ok");
    expect(response.products.map(p => p.product.id)).toEqual(["cerluten", "pinealon"]);
    expect(response.productIntent).toBe("discovery");
  });

  it("keeps verified dosing facts", async () => {
    const message = "How do I take Pinealon in the morning?";
    const draft = (await answerPeppy({ message }, { catalog })).response;
    expect(draft.dosingFacts).toBeDefined();
    const { response, meta } = await answerPeppy({ message }, { catalog, callLlm: reply("Follow the manufacturer's directions for Pinealon shown here.") });
    expect(meta.llm).toBe("ok");
    expect(response.dosingFacts).toEqual(draft.dosingFacts);
    expect(response.products.map(p => p.product.id)).toEqual(["pinealon"]);
  });

  it("drops references to studies that weren't retrieved", () => {
    const known = new Set(["21978084", "10.1089/rej.2011.1172"]);
    const text = "Pinealon was studied in cells (PMID: 21978084). Another study (PMID 99999999) found more. See 10.1089/rej.2011.1172.";
    expect(withoutUnknownReferences(text, known)).toEqual({
      text: "Pinealon was studied in cells (PMID: 21978084). See 10.1089/rej.2011.1172.",
      removed: 1,
    });
  });

  it("flags only unexpected fallbacks", async () => {
    expect((await answerPeppy({ message: "What is Pinealon?" }, { catalog })).response.aiUnavailable).toBe(true);
    expect((await answerPeppy({ message: "How much is shipping?" }, { catalog })).response.aiUnavailable).toBeUndefined();
  });


  it("does not repeat a related-preparation finding under two Explore the science headings", async () => {
    const { response, meta } = await answerPeppy(
      { message: "What is Gotratix?" },
      {
        catalog,
        callLlm: async () =>
          JSON.stringify({
            summary:
              "Gotratix is a natural muscle-tissue peptide complex (A-18) from the Khavinson bioregulator family, developed to support muscle function. Related muscle peptide research has examined cell activity in animal tissue cultures [1]. Published research on Gotratix itself has not been identified.",
            learnMore: [
              {
                heading: "Research on a related muscle preparation",
                body: "In animal tissue cultures, a related muscle polypeptide complex stimulated renewal of muscle cells [1]. This was not a study of the finished Gotratix product or of recovery in people.",
              },
            ],
            sourceIds: ["pmid:28243903"],
            products: [{ id: "gotratix" }],
            followUps: [],
            suggestions: [],
          }),
      }
    );
    expect(meta.llm).toBe("ok");
    const related = (response.learnMore ?? []).filter(s => /related/i.test(s.heading ?? ""));
    expect(related).toHaveLength(1);
    expect(related[0].body).toContain("not a study of the finished Gotratix product");
    expect(response.summary).not.toMatch(/examined cell activity/);
    expect(response.summary).toContain("Peer-reviewed research on Gotratix itself has not been identified in the literature reviewed");
    expect(response.summary).toContain("it is not research on Gotratix itself");
  });

  it.each(["Bonothyrk", "Glandokort"])("keeps the manufacturer brochure report under Explore the science for %s", async name => {
    const { response, meta } = await answerPeppy(
      { message: `What is ${name}?` },
      {
        catalog,
        callLlm: async () =>
          JSON.stringify({
            summary: `${name} is a natural peptide complex from the Khavinson bioregulator family. Research specifically on ${name} was not identified in the literature reviewed.`,
            learnMore: [
              {
                heading: "How peptide bioregulators are studied",
                body: `Khavinson research proposes that some short peptides may influence gene activity inside cells [1]. This is a general proposed mechanism, not one demonstrated specifically for ${name}.`,
              },
            ],
            sourceIds: ["pmid:34834147"],
            products: [],
            followUps: [],
            suggestions: [],
          }),
      }
    );
    expect(meta.llm).toBe("ok");
    const notes = (response.learnMore ?? []).filter(s => s.heading === "Manufacturer brochure report");
    expect(notes).toHaveLength(1);
    expect(notes[0].body).toContain(name);
    expect(notes[0].body).toContain("not a verified peer-reviewed publication");
  });
});
