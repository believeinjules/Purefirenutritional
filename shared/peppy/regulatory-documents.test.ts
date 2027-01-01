import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { CYTOMAX_COPY } from "../../client/src/data/pdpCopy/cytomax";
import { getProductFacts } from "../product-facts";
import { buildCatalog } from "./catalog";
import { dosingAnswer, verified, verifiedFacts } from "./product-data";
import { REGULATORY_DOCUMENTS, regulatoryDocumentsFor } from "./regulatory-documents";
import { answerPeppy } from "./respond";

const catalog = buildCatalog(products as never);

describe("Zhenoluten regulatory documents", () => {
  it("stores four document sources with one evidence class each and existing original images", () => {
    expect(regulatoryDocumentsFor("zhenoluten")).toHaveLength(4);
    expect(new Set(regulatoryDocumentsFor("zhenoluten").map(d => d.id)).size).toBe(4);
    expect(regulatoryDocumentsFor("zhenoluten").map(d => d.evidenceClass)).toEqual([
      "regulatory registration",
      "manufacturer's registered usage instructions",
      "patent documentation",
      "patent documentation",
    ]);
    for (const d of REGULATORY_DOCUMENTS) {
      expect(d.id).toMatch(/^doc:/);
      expect(d.attribution.length).toBeGreaterThan(0);
      expect(existsSync(path.resolve(__dirname, "../../client/public", d.originalImage.slice(1)))).toBe(true);
    }
  });


  it("uses the registered directions and contraindications on the page and in Pepita", () => {
    const f = getProductFacts("zhenoluten")!;
    const text = "For women: 1–2 capsules 1–2 times a day with meals, for a 1-month course. If needed, the course may be repeated after 3–6 months.";
    expect(f.pdp?.directions).toBe(text);
    expect(f.pdp?.directionsBasis).not.toMatch(/no regimen shown/);
    expect(CYTOMAX_COPY.zhenoluten.streamlined?.labeledDirections?.text).toBe(text);
    expect(CYTOMAX_COPY.zhenoluten.streamlined?.labeledDirections?.attribution).toContain("RU.77.99.88.003.R.002508.09.25");
    expect(CYTOMAX_COPY.zhenoluten.streamlined?.safety.join(" ")).toContain("tendency to bowel function disorders (tablet form)");
    expect(verified("zhenoluten", "labelDirections")).toBe(text);
    expect(verified("zhenoluten", "contraindications")).toContain("pregnancy, breastfeeding, and a tendency to bowel function disorders (tablet form)");
    expect(dosingAnswer("zhenoluten", "Zhenoluten").text).toContain("doc:zhenoluten-sgr-annex");
    expect(verifiedFacts("zhenoluten").regulatoryDocuments).toHaveLength(regulatoryDocumentsFor("zhenoluten").length);
    expect(JSON.stringify(CYTOMAX_COPY.zhenoluten)).not.toContain("4-6 months");
    expect(JSON.stringify(CYTOMAX_COPY.zhenoluten)).not.toContain("2290936");
  });

  it("answers document questions with separate document citations", async () => {
    const { response } = await answerPeppy({ message: "Is Zhenoluten covered by patent 2290936?" }, { catalog });
    const text = response.sections.map(s => s.body).join("\n");
    expect(text).toContain("doc:patent-RU2290936");
    expect(text).toContain("does not name Zhenoluten");
    expect(response.research.some(s => s.id.startsWith("doc:"))).toBe(false);

    const reg = await answerPeppy({ message: "What is the registration of Zhenoluten?" }, { catalog });
    expect(reg.response.sections.map(s => s.body).join("\n")).toContain("doc:zhenoluten-sgr-RU.77.99.88.003.R.002508.09.25");

    const other = await answerPeppy({ message: "How should I store Endoluten?" }, { catalog });
    expect(other.response.sections.map(s => s.body).join("\n")).not.toContain("doc:zhenoluten");
  });
});
