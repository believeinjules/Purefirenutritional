import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { bioregulatorDocuments } from "../../client/src/data/bioregulatorDocuments";
import { FORMULA_PDP_CONTENT } from "../../client/src/data/formulaPreviewContent";
import { BIOREGULATOR_BATCH_IDS, BIOREGULATOR_CONSULT_LINE } from "../bioregulator-safety";
import { getProductFacts } from "../product-facts";
import { buildCatalog } from "./catalog";
import { dosingAnswer, getProductData, verified, verifiedFacts } from "./product-data";
import { REGULATORY_DOCUMENTS, regulatoryDocumentsFor } from "./regulatory-documents";
import { answerPeppy } from "./respond";

const catalog = buildCatalog(products as never);

describe("Bioregulator registration batch", () => {
  it("loads certificates and annexes for 20 capsule products, excluding linguals and new patents", () => {
    expect(BIOREGULATOR_BATCH_IDS).toHaveLength(20);
    expect(bioregulatorDocuments.map(d => d.productId)).toEqual([...BIOREGULATOR_BATCH_IDS]);
    expect(new Set(REGULATORY_DOCUMENTS.map(d => d.id)).size).toBe(REGULATORY_DOCUMENTS.length);
    for (const id of BIOREGULATOR_BATCH_IDS) {
      const docs = regulatoryDocumentsFor(id);
      expect(docs.map(d => d.evidenceClass), id).toEqual(["regulatory registration", "manufacturer's registered usage instructions"]);
      expect(getProductFacts(id)?.regulatoryRegistration?.sources, id).toEqual(docs.map(d => d.id));
      for (const d of docs) {
        expect(d.id).toMatch(/^doc:/);
        expect(existsSync(path.resolve(__dirname, "../../client/public", d.originalImage.slice(1))), d.id).toBe(true);
      }
      const published = bioregulatorDocuments.find(d => d.productId === id)!;
      for (const d of published.documents) expect(d.translation, d.id).not.toMatch(/[А-Яа-яЁё]/);
    }
    expect(REGULATORY_DOCUMENTS.filter(d => d.productId !== "zhenoluten").some(d =>
      d.evidenceClass === "patent documentation" || /lingual|revilab-sl/.test(d.productId))).toBe(false);
  });

  it("keeps the selected directions and applies the shared safety information", async () => {
    for (const id of BIOREGULATOR_BATCH_IDS) {
      const name = getProductFacts(id)!.name;
      expect(verified(id, "contraindications"), id).toContain("Contraindications: individual intolerance to the components, pregnancy, and breastfeeding.");
      expect(verified(id, "contraindications"), id).not.toMatch(/bowel/i);
      expect(dosingAnswer(id, name).text, id).not.toContain("The registered directions for");
      const { response } = await answerPeppy({ message: "How should I take " + name + "?" }, { catalog });
      expect(response.bioregulatorSafety?.consultation, id).toBe(BIOREGULATOR_CONSULT_LINE);
    }
    for (const id of [...BIOREGULATOR_BATCH_IDS, "zhenoluten"]) {
      expect(FORMULA_PDP_CONTENT[id].streamlined?.safety.join(" "), id).toContain(BIOREGULATOR_CONSULT_LINE);
      expect(verifiedFacts(id).consultation, id).toBe(BIOREGULATOR_CONSULT_LINE);
    }
    expect(getProductData("endoluten")?.schedules.find(s => s.protocolType === "label")?.everyNDays).toBe(3);
    expect(verified("zhenoluten", "contraindications")).toContain("tendency to bowel function disorders (tablet form)");
  });

  it("answers registration and pregnancy questions from the approved information", async () => {
    const reg = await answerPeppy({ message: "What is the registration of Cartalax?" }, { catalog });
    const body = reg.response.sections.map(s => s.body).join("\n");
    expect(body).toContain("doc:cartalax-sgr-RU.77.99.88.003.R.002082.08.25");
    expect(body).toContain("not FDA approval");

    const pregnancy = await answerPeppy({ message: "Can I take Endoluten while pregnant?" }, { catalog });
    expect(pregnancy.response.summary).toContain("Do not use Endoluten during pregnancy or while breastfeeding.");

    const lingual = await answerPeppy({ message: "How should I store Endoluten lingual?" }, { catalog });
    expect(lingual.response.bioregulatorSafety).toBeUndefined();
  });
});
