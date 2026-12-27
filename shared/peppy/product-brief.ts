/**
 * Short, direct product answers for Pepita's built-in mode.
 *
 * Each answer says what the product is, gives at most one cited research finding, and
 * closes with one line on what remains unestablished. Composition details and further
 * research go under "Explore the science".
 */
import { buildCompareRecord, type CompareProductRecord } from "../compare.js";
import { isCompliantProductCopy } from "./claims.js";
import { normalizeCitationText } from "./citations.js";
import { answerWordCount } from "./disclosure.js";
import { sentenceChunks, toInlinePhrase } from "./text.js";
import type { AnswerSection, PeppyProduct, PeppySourceCard } from "./types.js";

interface ProductClaim {
  sourceId: string;
  /** Products this statement directly concerns. */
  productIds?: readonly string[];
  /** Verified peptide sequences this statement concerns. */
  sequences?: readonly string[];
  claim: string;
}

/** Statements that restate one verified study's finding. Product-specific ones come first. */
const PRODUCT_CLAIMS: readonly ProductClaim[] = [
  { sourceId: "pmid:39518916", productIds: ["pinealon"], claim: "In laboratory research, EDR has shown protective effects against age-related changes in neurons" },
  { sourceId: "pmid:21978084", productIds: ["pinealon"], claim: "In cell cultures, Pinealon limited oxidative stress and cell death" },
  { sourceId: "pmid:17969590", productIds: ["endoluten"], claim: "In a study of old monkeys and older adults, the related pineal preparations Epithalamin and Epitalon restored night-time melatonin release" },
  { sourceId: "pmid:29124531", productIds: ["endoluten"], claim: "Mass spectrometry has detected the AEDG sequence inside the pineal peptide complex" },
  { sourceId: "pmid:33237528", productIds: ["vladonix"], claim: "In laboratory research, the related thymus preparation Thymalin moved human blood stem cells toward mature T-cell markers" },
  { sourceId: "pmid:35408963", productIds: ["crystagen", "vladonix"], claim: "In a human immune cell line, several Khavinson peptides changed cell proliferation and inflammatory signalling" },
  { sourceId: "pmid:32399807", productIds: ["cartalax"], claim: "In laboratory research, AED changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:18306703", productIds: ["cartalax"], claim: "In rats, the AED peptide limited bone-density loss after ovary removal" },
  { sourceId: "pmid:32399807", productIds: ["vesugen"], claim: "In laboratory research, KED changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:30859383", productIds: ["visoluten"], claim: "A research overview describes how retinal peptides are proposed to act on gene expression in the retina" },
  { sourceId: "pmid:25408528", productIds: ["ventfort"], claim: "In ageing vascular cell cultures, short vascular peptides increased cell-renewal markers" },
  { sourceId: "pmid:27383168", productIds: ["ventfort"], claim: "In old rats, a vascular peptide preparation increased microvessel density in the brain cortex" },
  { sourceId: "pmid:36611900", productIds: ["chelohart", "ventfort", "vesugen"], claim: "A research review examines ageing-related inflammation in heart and vessel cells and where vascular peptides might act" },
  { sourceId: "pmid:24958378", productIds: ["pielotax"], claim: "In ageing kidney-cell cultures, a kidney polypeptide complex activated cell-renewal markers" },
  { sourceId: "pmid:29624410", productIds: ["panaxod"], claim: "A systematic review of 10 studies found modest evidence that ginseng reduces fatigue" },
  { sourceId: "pmid:33742704", productIds: ["prime-peptide-collagen"], claim: "A meta-analysis of 19 trials found that hydrolysed collagen improved skin hydration and elasticity compared with placebo" },
  { sourceId: "pmid:39518916", sequences: ["KED"], claim: "In laboratory research, the KED peptide reduced age-related changes in neurons" },
  { sourceId: "pmid:39518916", sequences: ["AEDG"], claim: "In laboratory research, the AEDG peptide reduced age-related changes in neurons" },
  { sourceId: "pmid:32399807", sequences: ["AED"], claim: "In laboratory research, the AED peptide changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:32399807", sequences: ["KE"], claim: "In laboratory research, the KE peptide changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:32399807", sequences: ["KED"], claim: "In laboratory research, the KED peptide changed the expression of ageing-related genes in human bone-marrow stem cells" },
  { sourceId: "pmid:28976144", sequences: ["EDP", "KE"], claim: "Laboratory research has examined how the short immune peptides KE and EDP affect immune cells in the spleen during ageing" },
  { sourceId: "pmid:22808515", sequences: ["AEDL", "KED"], claim: "In ageing human cell cultures, pancreatic, bronchial and vascular short peptides raised differentiation markers in their matching cell types" },
  { sourceId: "pmid:27909961", sequences: ["EDL", "KE", "EDP"], claim: "Molecular modelling studies suggest how short peptides such as KE and EDL might bind DNA sequences" },
  { sourceId: "pmid:20210190", productIds: ["revilab-ml-04", "revilab-sl-01"], claim: "In rat heart-muscle tissue cultures, the synthetic tetrapeptide Cardiogen stimulated cell proliferation" },
  { sourceId: "pmid:15085253", productIds: ["revilab-sl-09"], claim: "In white blood cells from older adults, short peptides including Prostamax loosened densely packed chromatin" },
  { sourceId: "pmid:39153379", productIds: ["revilab-anti-age"], claim: "A research review describes carnosine as a compound studied for age-related changes in physiological function" },
  { sourceId: "pmid:40527450", productIds: ["revilab-pro-elements"], claim: "A research review describes glycine's links to glutathione and collagen metabolism" },
  { sourceId: "pmid:39858482", productIds: ["revilab-anti-age-serum-5"], claim: "A research review describes the proposed actions of cosmetic peptides on skin" },
];

/** General mechanism statement, used only for peptide products with no product-specific finding. */
const GENERAL_CLAIM: ProductClaim = {
  sourceId: "pmid:34834147",
  claim: "Researchers propose that short peptides can enter cell nuclei and influence gene expression",
};

export const GENERAL_PEPTIDE_SOURCE = GENERAL_CLAIM.sourceId;

export function productRecord(p: PeppyProduct): CompareProductRecord {
  return buildCompareRecord({ id: p.id, name: p.name, category: p.category, ingredients: p.ingredients, description: p.summary });
}

export function isKhavinsonPeptide(r: CompareProductRecord): boolean {
  return /cytomax|cytogen/i.test(r.shortFamily);
}

/** Cited findings for a product, as "statement [n]." strings indexed into `sources`. */
export function productFindings(record: CompareProductRecord, sources: readonly PeppySourceCard[], max = 1): string[] {
  const sequences = new Set(record.ingredients.map(i => i.sequence).filter(Boolean));
  const out: string[] = [];
  const used = new Set<string>();
  const add = (c: ProductClaim) => {
    if (out.length >= max || used.has(c.sourceId)) return;
    const at = sources.findIndex(s => s.id === c.sourceId);
    if (at < 0) return;
    const text = normalizeCitationText(`${c.claim} [${at + 1}].`, sources);
    if (!text.includes(`[${at + 1}]`)) return;
    used.add(c.sourceId);
    out.push(text);
  };
  for (const c of PRODUCT_CLAIMS) if (c.productIds?.includes(record.id)) add(c);
  for (const c of PRODUCT_CLAIMS) if (c.sequences?.some(s => sequences.has(s))) add(c);
  if (!out.length && isKhavinsonPeptide(record)) add(GENERAL_CLAIM);
  return out;
}

const IDENTITY_OVERRIDES: Record<string, string> = {
  pinealon: "Pinealon is a synthetic peptide composed of three amino acids (EDR), studied primarily in relation to brain function and cellular aging.",
  "revilab-anti-age-serum-5": "Revilab Evolution Anti-A.G.E. Serum №5 is a topical facial serum that combines a synthesized pineal peptide complex with cosmetic peptides, botanical actives and hyaluronic acid.",
};

const sentence = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`);

function article(phrase: string): string {
  if (/^(?:a|an|the)\s/i.test(phrase)) return phrase;
  return `${/^[aeiou]/i.test(phrase) ? "an" : "a"} ${phrase}`;
}

/** Drops parenthetical codes and sequences from a long composition line. */
function withoutCodes(lineage: string): string {
  return lineage.replace(/\s*\((?:AA|AC|A)-\d+[^)]*\)/g, "");
}

/** Shortens a long composition line on a clause boundary. */
export function conciseLineage(lineage: string, maxWords = 24): string {
  if (answerWordCount(lineage) <= maxWords) return lineage;
  const plain = withoutCodes(lineage);
  if (answerWordCount(plain) <= maxWords && !/combining synthesized .+? short peptides/.test(plain)) return plain;
  const head = plain.split(/\s+(?:combining|providing|paired with|with)\s+/)[0];
  const peptides = plain.match(/combining synthesized (.+?) short peptides/);
  if (peptides) {
    const tissues = peptides[1].replace(/,? and /, ", ").split(", ");
    const list = tissues.length > 1 ? `${tissues.slice(0, -1).join(", ")} and ${tissues[tissues.length - 1]}` : tissues[0];
    const rest = /sublingual/.test(head) ? "" : " with added nutrients";
    return `${head} that combines synthesized ${list} peptides${rest}`;
  }
  const items = plain.slice(head.length).replace(/^\s+(?:combining|providing|paired with|with)\s+/, "").split(/,\s*/);
  if (head !== plain && items.length > 2) return `${head} that includes ${items[0]}, ${items[1]} and other ingredients`;
  return plain;
}

/** One clean sentence saying what a product is. */
export function productIdentity(p: PeppyProduct, lineage?: string): string {
  if (IDENTITY_OVERRIDES[p.id]) return IDENTITY_OVERRIDES[p.id];
  if (lineage) return sentence(`${p.name} is ${conciseLineage(lineage)}`);
  const summary = (p.summary ?? "").replace(/\s+/g, " ").trim();
  if (!summary) return `${p.name} is in our catalog.`;
  const esc = p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const first = sentenceChunks(summary)[0]
    .replace(new RegExp(`^${esc}\\s*[—–-]\\s*`, "i"), "")
    .replace(new RegExp(`^${esc}\\s+is\\s+`, "i"), "")
    .replace(/,? developed at the St\. Petersburg Institute of Bioregulation and Gerontology/i, "")
    .replace(/[.…]+$/, "")
    .trim();
  const record = productRecord(p);
  if (isKhavinsonPeptide(record)) {
    const seq = record.ingredients.find(i => i.sequence)?.sequence;
    let base = first.replace(/^(?:A|An) /, m => m.toLowerCase());
    if (seq && !base.includes(seq)) base = /\((AC-\d+);[^)]*\)/.test(base) ? base.replace(/\((AC-\d+);[^)]*\)/, `($1, ${seq})`) : `${base}, built on the ${seq} sequence`;
    return sentence(`${p.name} is ${base}`);
  }
  if (/^(?:enriched|built|formulated|designed)\b/i.test(first)) return sentence(`${p.name} is ${toInlinePhrase(first)}`);
  if (/^(?:supports|contains|combines|provides)\b/i.test(first)) return sentence(`${p.name} ${toInlinePhrase(first)}`);
  if (/^(?:a|an|the)\s/i.test(first)) return sentence(`${p.name} is ${toInlinePhrase(first)}`);
  if (/^\w+'s\s/.test(first)) return sentence(`${p.name} is ${first}`);
  if (/\b(?:formula|complex|concentrate|protector|nutraceutical|shake|liquid|bioregulator)\b/i.test(first.split(/\s+(?:for|from|with|based|combining|designed|of)\s+/)[0]))
    return sentence(`${p.name} is ${article(toInlinePhrase(first))}`);
  return sentence(`${p.name}: ${first}`);
}

/** One short closing line on what is not established. */
export function productLimitation(p: PeppyProduct, note?: string): string {
  if (p.id === "pinealon") return "Its clinical benefits in humans remain insufficiently established.";
  if (!note) return "There is no published research on this exact product, so its effects have not been shown.";
  const first = sentenceChunks(note.replace(/\s+/g, " ").trim())[0] ?? note;
  if (/as a finished formula has no PubMed-indexed trials/.test(first)) return "The finished formula itself has not been tested in published trials.";
  if (answerWordCount(first) <= 24) return first;
  const clause = first.split(/;\s*/)[0].replace(/[.,]$/, "");
  if (answerWordCount(clause) >= 6) return sentence(clause);
  return "Its clinical benefits in humans remain insufficiently established.";
}

/** Deeper material for the collapsed "Explore the science" section. */
export function productScience(
  p: PeppyProduct,
  record: CompareProductRecord,
  sources: readonly PeppySourceCard[],
  evidence: { lineage: string; productNote: string } | undefined,
  shown: string
): AnswerSection[] {
  const out: AnswerSection[] = [];
  const more = productFindings(record, sources, 3).filter(f => !shown.includes(f));
  if (more.length) out.push({ heading: "Further research", body: more.join(" ") });
  if (evidence) {
    if (conciseLineage(evidence.lineage) !== evidence.lineage)
      out.push({ heading: "Composition", body: sentence(`${p.name} is ${evidence.lineage}`) });
    if (!shown.includes(evidence.productNote)) out.push({ heading: "What remains unestablished", body: evidence.productNote });
  } else if (isKhavinsonPeptide(record)) {
    out.push({
      heading: "What remains unestablished",
      body: "Most available research examines related peptides rather than this exact oral formulation, and clinical benefits in humans have not been established.",
    });
  }
  return out;
}

export function ingredientAnswer(p: PeppyProduct, lineage?: string): string | null {
  if (lineage && /combining|providing/.test(lineage)) return sentence(`${p.name} is ${lineage}`);
  const list = p.ingredients.filter(i => i.trim());
  if (!list.length) return null;
  const text = `${p.name} contains ${list.join(", ")}.`;
  return isCompliantProductCopy(text) ? text : null;
}
