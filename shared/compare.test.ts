import { describe, expect, it } from "vitest";
import {
  analyzeCompareOverlap,
  BRAIN_PILOT_COMPARE_IDS,
  buildCompareCostSummary,
  buildCompareRecord,
  buildPepitasTake,
  isAllowedResearchUrl,
  parseIngredientIdentity,
  sanitizeCompareIds,
} from "./compare";

describe("shared/compare — verified product & evidence foundation", () => {
  it("never equates A-5, AC-5, and AA-5 peptide code families", () => {
    const a5 = parseIngredientIdentity("Brain peptide complex A-5 (natural extract)");
    const ac5 = parseIngredientIdentity("Brain peptide complex AC-5 (arginine, glutamic acid, aspartic acid)");
    const aa5 = parseIngredientIdentity("Brain peptide complex (AA-5)");
    expect(a5.code).toBe("A-5");
    expect(ac5.code).toBe("AC-5");
    expect(aa5.code).toBe("AA-5");
    expect(new Set([a5.exactKey, ac5.exactKey, aa5.exactKey]).size).toBe(3);
  });

  it("builds clean English records for Cerluten, Pinealon, and Revilab ML 03 without raw Russian or 'not verified yet'", () => {
    const cerluten = buildCompareRecord({ id: "cerluten", name: "Cerluten", priceUSD: 72 });
    const pinealon = buildCompareRecord({ id: "pinealon", name: "Pinealon", priceUSD: 72 });
    const ml03 = buildCompareRecord({ id: "revilab-ml-03", name: "Revilab ML 03", priceUSD: 168 });

    for (const r of [cerluten, pinealon, ml03]) {
      expect(r.biologicalAssociation).not.toMatch(/[\u0400-\u04FF]/);
      expect(r.labelDirections).not.toMatch(/not verified yet/i);
      for (const c of r.cautionsAndUnknowns) {
        expect(c).not.toMatch(/[\u0400-\u04FF]/);
        expect(c).not.toMatch(/not verified yet/i);
      }
      expect(r.evidence.sources.length).toBeGreaterThan(0);
      for (const s of r.evidence.sources) {
        expect(isAllowedResearchUrl(s.url)).toBe(true);
        expect(s.url).not.toMatch(/nanopeptidi|peptideproduct/i);
      }
    }

    expect(cerluten.labelDirections).toBe("See product label for directions.");
    expect(pinealon.labelDirections).toBe("See product label for directions.");
    expect(ml03.labelDirectionsVerified).toBe(true);
    expect(ml03.labelDirections).toContain("1 capsule once a day");
  });

  it("classifies Cerluten + Pinealon + Revilab ML 03 as potential focus overlap, NOT confirmed identical ingredients", () => {
    const records = [
      buildCompareRecord({ id: "cerluten", name: "Cerluten", priceUSD: 72 }),
      buildCompareRecord({ id: "pinealon", name: "Pinealon", priceUSD: 72 }),
      buildCompareRecord({ id: "revilab-ml-03", name: "Revilab ML 03", priceUSD: 168 }),
    ];
    const overlap = analyzeCompareOverlap(records);
    expect(overlap.confirmedSharedIngredients).toEqual([]);
    expect(overlap.kind).toBe("potential-related-focus");
    expect(overlap.potentialFocusOverlap.hasOverlap).toBe(true);
    expect(overlap.potentialFocusOverlap.headline).toBe("Potential formulation overlap");
    expect(overlap.potentialFocusOverlap.note).toBe(
      "Shared biological focus, but not confirmed ingredient equivalence."
    );
  });

  it("computes per-day cost ONLY when verified label directions & capsule count support it", () => {
    const cerluten = buildCompareRecord({ id: "cerluten", name: "Cerluten", priceUSD: 72 });
    const ml03 = buildCompareRecord({ id: "revilab-ml-03", name: "Revilab ML 03", priceUSD: 168 });

    const cerlutenCost = buildCompareCostSummary(cerluten, 72, "20 Capsules");
    expect(cerlutenCost.verifiedCourseEstimate).toBeNull();
    expect(cerlutenCost.packagePriceLabel).toBe("$72 (20 Capsules)");

    const ml03Cost = buildCompareCostSummary(ml03, 168, "30 Capsules");
    expect(ml03Cost.verifiedCourseEstimate).toContain("$5.60/day");
  });

  it("builds a concise 30–50 word Pepita's Take for 2-product and 3-product sets without claiming ongoing research", () => {
    const cerluten = buildCompareRecord({ id: "cerluten", name: "Cerluten", priceUSD: 72 });
    const pinealon = buildCompareRecord({ id: "pinealon", name: "Pinealon", priceUSD: 72 });
    const ml03 = buildCompareRecord({ id: "revilab-ml-03", name: "Revilab ML 03", priceUSD: 168 });

    const take2 = buildPepitasTake([cerluten, pinealon], analyzeCompareOverlap([cerluten, pinealon]));
    const words2 = take2.trim().split(/\s+/).length;
    expect(words2).toBeGreaterThanOrEqual(28);
    expect(words2).toBeLessThanOrEqual(95);
    expect(take2).toContain("Cerluten");
    expect(take2).toContain("Pinealon");
    expect(take2).not.toContain("Revilab ML 03");
    expect(take2).not.toMatch(/ongoing/i);

    const take3 = buildPepitasTake([cerluten, pinealon, ml03], analyzeCompareOverlap([cerluten, pinealon, ml03]));
    const words3 = take3.trim().split(/\s+/).length;
    expect(words3).toBeGreaterThanOrEqual(28);
    expect(words3).toBeLessThanOrEqual(95);
    expect(take3).toContain("Cerluten");
    expect(take3).toContain("Pinealon");
    expect(take3).toContain("Revilab ML 03");
    expect(take3).not.toMatch(/ongoing/i);
  });

  it("sanitizes compare IDs: deduplicates, caps at 3, and excludes hidden products", () => {
    expect(
      sanitizeCompareIds(["cerluten", "calsil-t", "pinealon", "cerluten", "revilab-ml-03", "endoluten"])
    ).toEqual([...BRAIN_PILOT_COMPARE_IDS]);
  });


  it("describes a shared formula category without saying the products share the same formulation", () => {
    const rec = (id: string, name: string) => buildCompareRecord({ id, name, priceUSD: 72 });
    const three = [rec("chitomur", "Chitomur"), rec("gotratix", "Gotratix"), rec("pielotax", "Pielotax")];
    const take3 = buildPepitasTake(three, analyzeCompareOverlap(three));
    expect(take3).toBe(
      "All three are single-tissue natural peptide extracts, each with its own tissue-specific peptide complex, so their target tissue and biological focus separate them. Chitomur is associated with the bladder and urinary function, Gotratix with muscle tissue, and Pielotax with the kidneys."
    );
    const two = [rec("chitomur", "Chitomur"), rec("gotratix", "Gotratix")];
    expect(buildPepitasTake(two, analyzeCompareOverlap(two))).not.toMatch(/same (?:kind of )?formulation/i);
    const synthetic = [rec("pinealon", "Pinealon"), rec("vesugen", "Vesugen"), rec("cartalax", "Cartalax")];
    const takeSynthetic = buildPepitasTake(synthetic, analyzeCompareOverlap(synthetic));
    expect(takeSynthetic).not.toMatch(/same (?:kind of )?formulation/i);
    expect(takeSynthetic).toContain("each with its own peptide sequence");
    const blends = [rec("revilab-ml-01", "Revilab ML 01"), rec("revilab-ml-02", "Revilab ML 02"), rec("revilab-ml-03", "Revilab ML 03")];
    expect(buildPepitasTake(blends, analyzeCompareOverlap(blends))).not.toMatch(/same (?:kind of )?formulation/i);
  });
});
