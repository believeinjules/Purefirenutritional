import type { PeppyResponse } from "./types.js";
import type { Analysis } from "./engine.js";
import { getProductFacts } from "../product-facts.js";
import { BIOREGULATOR_BATCH_IDS, BIOREGULATOR_CONSULT_LINE as CONSULT, usesBioregulatorConsult } from "../bioregulator-safety.js";
import { DOCTOR_CONSULT_LINE, PRODUCT_NOTES_HEADING } from "./product-notes.js";

const CONTRA = "Contraindications: individual intolerance to the components, pregnancy, and breastfeeding.";
const PREGNANCY_START = "There's no safety research on peptide bioregulators";
const DOSING_CAUTION = "Check the amount with your doctor first if you take medicines, are pregnant or breastfeeding, have a hormone-sensitive condition or have surgery coming up.";

// Standalone general consultation sentences. Specific emergency advice is left intact.
const GENERIC = [
  /^(?:please\s+)?(?:always\s+)?(?:consult|talk to|talk with|speak to|speak with|check with|confer with|ask)\s+(?:your|a|an)\s+(?:qualified\s+)?(?:doctor|healthcare professional|healthcare provider|healthcare practitioner|clinician|medical professional)(?:\s+or\s+healthcare\s+(?:professional|practitioner|provider))?(?:\s+(?:first|before (?:use|using|starting|taking)(?:\s+(?:this|it|any(?: new)? supplements?|the product))?))?[.!]/i,
  /^Consult a healthcare professional before use, especially if you take medications or have a medical condition\./i,
  /^Before use, consultation with a doctor is recommended\./i,
  /^Please consult with a medical\/healthcare professional\./i,
];

function tidy(s: string): string {
  return s.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Applies the approved bioregulator safety wording to directions and safety answers. */
export function withBioregulatorSafety(
  r: PeppyResponse,
  a: Analysis,
  req: { message: string; productId?: string; compareProductIds?: string[] },
): PeppyResponse {
  if (a.redFlag || r.mode === "urgent" || a.shippingQuestion || a.greeting || a.offTopic) return r;
  if (/\b(?:lingual|sublingual|under the tongue)\b|revilab\s*sl\b/i.test(req.message)) return r;
  const relevant =
    a.intent === "dosage" || a.intent === "safety" || !!a.safetyKind || !!r.dosingFacts ||
    r.layout === "dosing" || r.layout === "protocol" ||
    /\b(?:dos(?:e|es|age|ing)|how (?:do|should|can) i take|directions|contraindicat\w*|pregnan\w*|breastfeed\w*)\b/i.test(req.message);

  let candidates: string[];
  if (a.mentioned.length) candidates = a.mentioned.map(p => p.id);
  else if (req.compareProductIds?.length) candidates = req.compareProductIds;
  else if (req.productId) candidates = [req.productId];
  else candidates = r.products.map(p => p.product.id);
  const ids = Array.from(new Set(candidates.filter(usesBioregulatorConsult)));
  if (!relevant || !ids.length) return r;

  const batch = ids.filter(id => BIOREGULATOR_BATCH_IDS.includes(id));
  const onlyBatch = candidates.every(id => BIOREGULATOR_BATCH_IDS.includes(id));

  // Remove the old general consultations; the visible block below carries the new line once.
  const clean = (text: string): string => {
    let s = text.split(DOCTOR_CONSULT_LINE).join(" ");
    s = s.split(CONSULT).join(" ");
    s = s.split("\n").map(line => line.split(/(?<=[.!?])\s+/).filter(sentence => !GENERIC.some(g => g.test(sentence.trim()))).join(" ")).join("\n");
    if (onlyBatch) {
      s = s.replace(/Not recommended during pregnancy or breastfeeding unless your doctor advises it\./gi, CONTRA);
      s = s.split(DOSING_CAUTION).join(CONTRA + " Extra care is needed if you take medicines, have a hormone-sensitive condition or have surgery coming up.");
    }
    return tidy(s);
  };

  let summary = r.summary;
  if (a.safetyKind === "pregnancy" && onlyBatch && summary.startsWith(PREGNANCY_START)) {
    const names = batch.map(id => getProductFacts(id)?.name ?? id);
    const list = names.length === 1 ? names[0] : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
    summary = `Do not use ${list} during pregnancy or while breastfeeding.`;
  }
  summary = clean(summary) || r.summary;

  const contraindications = ids.map(id => {
    const name = getProductFacts(id)?.name ?? id;
    if (id === "zhenoluten") return "Zhenoluten — Contraindications: individual intolerance to the components, pregnancy, breastfeeding, and a tendency to bowel function disorders (tablet form).";
    return (ids.length > 1 ? name + " — " : "") + CONTRA;
  });
  const unique = Array.from(new Set(contraindications));
  const grouped = ids.length > 1 && batch.length === ids.length
    ? [ids.map(id => getProductFacts(id)?.name ?? id).join(", ") + " — " + CONTRA]
    : unique;

  const sections = r.sections.flatMap(s => {
    if (s.heading === PRODUCT_NOTES_HEADING && s.body.includes(DOCTOR_CONSULT_LINE)) {
      const body = tidy(s.body.split(DOCTOR_CONSULT_LINE).join(CONSULT));
      return [{ ...s, body }];
    }
    if (s.body.includes("Source (Regulatory registration") || s.body.includes("Source (Manufacturer's registered usage instructions")) return [s];
    const body = clean(s.body);
    return body ? [{ ...s, body }] : [];
  });
  if (!sections.some(s => s.body.includes(CONSULT)))
    sections.push({ heading: PRODUCT_NOTES_HEADING, body: CONSULT });

  return {
    ...r,
    summary,
    sections,
    ...(r.accordions ? { accordions: r.accordions.map(x => ({ ...x, body: clean(x.body) || x.body })) } : {}),
    ...(r.safety ? { safety: { ...r.safety, body: onlyBatch && a.safetyKind === "pregnancy"
      ? "Do not use these products during pregnancy or while breastfeeding. " + CONTRA
      : clean(r.safety.body) || r.safety.body } } : {}),
    bioregulatorSafety: { contraindications: grouped, consultation: CONSULT },
  };
}
