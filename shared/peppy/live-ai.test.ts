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
});
