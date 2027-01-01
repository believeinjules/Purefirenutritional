import { BIOREGULATOR_BATCH_IDS } from "../bioregulator-safety.js";
/**
 * Regulatory and patent documents for Pepita. These are not studies and never enter the
 * numbered research citations (research-registry.ts / citations.ts).
 */
import DATA from "./regulatory-documents.json" with { type: "json" };

export type DocumentEvidenceClass =
  | "regulatory registration"
  | "manufacturer's registered usage instructions"
  | "patent documentation"
  | "preclinical research"
  | "human clinical evidence";

export interface RegulatoryDocument {
  id: string;
  productId: string;
  evidenceClass: DocumentEvidenceClass;
  title: string;
  titleOriginal: string;
  attribution: string;
  originalImage: string;
  authenticityPath: string;
  statements: string[];
  doesNotEstablish: string[];
}

export const REGULATORY_DOCUMENTS = DATA as RegulatoryDocument[];

export function regulatoryDocumentsFor(productId: string): RegulatoryDocument[] {
  return REGULATORY_DOCUMENTS.filter(d => d.productId === productId);
}

export function regulatoryDocumentContext(productId: string) {
  return regulatoryDocumentsFor(productId).map(d => ({
    id: d.id,
    evidenceClass: d.evidenceClass,
    title: d.title,
    attribution: d.attribution,
    statements: d.statements,
    doesNotEstablish: d.doesNotEstablish,
  }));
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function documentCitation(d: RegulatoryDocument): string {
  return "Source (" + cap(d.evidenceClass) + "; " + d.id + "): " + d.attribution + ".";
}

/** Direct answers when a customer asks about these documents or Zhenoluten storage. */
export function regulatoryDocumentAnswer(message: string, mentionedIds: string[]): { heading: string; body: string }[] {
  const patent = /\bpatents?\b|2290936|RD0030961|РД0030961/i.test(message);
  const zheno = mentionedIds.includes("zhenoluten") || /zhenoluten|genoluten|женолутен|RU\.77\.99\.88\.003\.R\.002508\.09\.25/i.test(message);
  const specificPatent = /2290936|RD0030961|РД0030961/i.test(message);
  if (!zheno && !specificPatent && !batchDocumentAnswer(message, mentionedIds).length) return [];
  const docs = regulatoryDocumentsFor("zhenoluten");
  const pick: RegulatoryDocument[] = [];
  if (patent && (zheno || specificPatent)) pick.push(...docs.filter(d => d.evidenceClass === "patent documentation"));
  if (zheno && /regist\w*|certificate\w*|FDA|EAEU|Rospotrebnadzor|RU\.77\.99\.88\.003\.R\.002508\.09\.25/i.test(message))
    pick.push(docs[0]);
  if (zheno && /\bstor(?:e|ed|age|ing)\b|shelf[\s-]?life|\bexpir\w*/i.test(message) && !(patent && !/shelf|stor/i.test(message)))
    pick.push(docs[1]);
  pick.push(...batchDocumentAnswer(message, mentionedIds));
  return pick.map(d => {
    const statements = d.evidenceClass === "manufacturer's registered usage instructions"
      ? d.statements.filter(s => /shelf life/i.test(s))
      : d.statements;
    return {
      heading: cap(d.evidenceClass),
      body: statements.join(" ") + "\n\n" + documentCitation(d),
    };
  });
}

/** Registration and storage answers for the additional bioregulator certificates. */
function batchDocumentAnswer(message: string, mentionedIds: string[]): RegulatoryDocument[] {
  const pick: RegulatoryDocument[] = [];
  const lower = message.toLowerCase();
  if (lower.includes("lingual") || lower.includes("sublingual")) return pick;
  const ids = mentionedIds.filter(id => BIOREGULATOR_BATCH_IDS.includes(id));
  for (const d of REGULATORY_DOCUMENTS) {
    if (!BIOREGULATOR_BATCH_IDS.includes(d.productId) || d.evidenceClass !== "regulatory registration") continue;
    const number = d.id.split("-sgr-")[1];
    if (number && message.includes(number) && !ids.includes(d.productId)) ids.push(d.productId);
  }
  for (const id of ids) {
    const docs = regulatoryDocumentsFor(id);
    const number = docs[0].id.split("-sgr-")[1];
    if (["regist", "certificate", "fda", "eaeu", "rospotrebnadzor"].some(w => lower.includes(w)) || message.includes(number))
      pick.push(docs[0]);
    if (/\bstor(?:e|ed|age|ing)\b|shelf[\s-]?life|\bexpir\w*/i.test(message))
      pick.push(docs[1]);
  }
  return pick.filter(Boolean);
}
