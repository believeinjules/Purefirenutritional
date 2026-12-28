/**
 * Server-side validation of LLM output. The model's JSON is never trusted:
 *  - citations must be ids we retrieved (anything else is dropped);
 *  - products must be candidates we offered, allowed by the guards, and in stock;
 *  - product copy must pass the claim filter (else curated copy, else dropped);
 *  - prose goes through the claim sanitiser; caps are applied;
 *  - safety notices and dosage directions always come from the deterministic engine.
 * Returns null when the output is unusable, so the caller serves the fallback answer.
 */
import { verifiedFacts } from "./product-data.js";
import {
  isCompliantEvidenceNote,
  isCompliantProductCopy,
  sanitizeAnswerProse,
  BANNED_TERMS,
} from "./claims.js";
import type { Analysis } from "./engine.js";
import { clampText, normalizeForMatch, sentenceChunks, withoutLinks } from "./text.js";
import { citedSourcesOnly, normalizeCitationText, stripCitationMarkers } from "./citations.js";
import { cardRelevance, customerWording, meaningfulScience, productIntentFor, withoutPersonalPreference, withoutPurchaseNudge } from "./communication.js";
import { isSoundCardCopy, withoutMisattribution } from "./attribution.js";
import {
  PEPPY_LIMITS,
  type AnswerSection,
  type PeppyProduct,
  type PeppyProductSuggestion,
  type PeppyResponse,
  type PeppySourceCard,
} from "./types.js";

const SYMPTOM_FOLLOW_UP = /\b(?:symptoms?|how long|tired\w*|fatigue|been going on|blood tests?|lab tests?|diagnos\w*|restoring function|getting back to normal)\b/i;

export interface ValidationReport {
  droppedSources: string[];
  droppedProducts: string[];
  rewrittenProductCopy: number;
  removedSentences: number;
  /** Sentences dropped for recommending other treatments/interventions. */
  removedInterventions?: number;
}

const NUM = /\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+)?/g;
/** True when every number in `text` appears in a verified field (or name) of the mentioned products. */
export function numbersAreVerified(text: string, mentioned: { id: string; name: string }[]): boolean {
  const pool = mentioned.map(p => `${p.name} ${JSON.stringify(verifiedFacts(p.id))}`).join(" ");
  const allowed = new Set((pool.match(NUM) ?? []).map(n => n.replace(/\s/g, "")));
  return (stripCitationMarkers(text).match(NUM) ?? []).every(n => allowed.has(n.replace(/\s/g, "")));
}

export function parseLlmJson(raw: string): Record<string, unknown> | null {
  if (typeof raw !== "string") return null;
  let text = raw.trim();
  const fence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) text = fence[1];
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Caps long prose on a sentence boundary, never mid-sentence. */
function clampSentences(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "), cut.lastIndexOf(".\n"));
  return end > 0 ? cut.slice(0, end + 1).trim() : clampText(text, max);
}
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function cleanList(v: unknown, max: number, maxLen: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr(v)) {
    const s = str(item);
    if (!s || s.length > maxLen || BANNED_TERMS.test(s)) continue;
    const key = normalizeForMatch(s);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}


const RELATED_HEADING = "Research on a related preparation or tissue-derived complex";
const RELATED_PREPARATIONS =
  /\b(?:Epithalamin|Epitalon|Thymalin|Cortexin|Prostatilen|Ventvil|Thyramin|Slavinorm|ha?emalin|Testiwell|Pancragen|gastric cytomedines)\b/i;
const RELATED_STOP = new Set([
  "about", "after", "animal", "been", "being", "cells", "complex", "complexes", "could", "finding", "findings", "from", "have", "human", "laboratory", "peptide", "peptides", "polypeptide", "preparation", "preparations", "related", "research", "researchers", "studied", "studies", "study", "their", "there", "these", "tissue", "which", "with",
]);

function relatedContentWords(text: string): Set<string> {
  const words = text.toLowerCase().replace(/\[[\d,\s]+\]/g, " ").match(/[a-z][a-z-]{4,}/g) ?? [];
  return new Set(words.filter(w => !RELATED_STOP.has(w)));
}

/** A sentence that reports a related-preparation finding, not the pointer that sends the reader to Explore the science. */
function describesRelatedFinding(text: string, relatedBody: string): boolean {
  if (/Explore the science/i.test(text)) return false;
  if (!/\b(?:research|stud(?:y|ies|ied)|found|stimulated|examined|reported|laboratory|trial|observed|increased|activated|regulated|looked)\b/i.test(text)) return false;
  if (/\brelated\b/i.test(text) && /\b(?:preparations?|complex(?:es)?|polypeptides?|peptides?|extracts?|cytomedines?)\b/i.test(text)) return true;
  if (RELATED_PREPARATIONS.test(text)) return true;
  const said = relatedContentWords(text);
  const known = relatedContentWords(relatedBody);
  let overlap = 0;
  Array.from(said).forEach(w => { if (known.has(w)) overlap++; });
  return overlap >= 3;
}

function splitRelatedClauses(sentence: string): string[] {
  const parts = sentence.split(/;\s+/);
  return parts.length > 1 ? parts : [sentence];
}

/**
 * Related-preparation research belongs under Explore the science.
 * The live model sometimes states it in the summary; move those sentences there,
 * and keep the curated related-preparation section available.
 */
function keepRelatedResearchInScience(
  summary: string,
  science: AnswerSection[] | undefined,
  draft: PeppyResponse
): { summary: string; science: AnswerSection[] | undefined } {
  const draftRelated = (draft.learnMore ?? []).filter(s => s.heading === RELATED_HEADING);
  if (!draftRelated.length) return { summary, science };
  const relatedBody = draftRelated.map(s => s.body).join(" ");
  const moved: string[] = [];
  const paragraphs = summary.split(/\n{2,}/).map(paragraph => {
    const keptSentences: string[] = [];
    for (const sentence of sentenceChunks(paragraph)) {
      const clauses = splitRelatedClauses(sentence);
      const kept: string[] = [];
      for (const clause of clauses) {
        if (describesRelatedFinding(clause, relatedBody)) moved.push(clause.trim());
        else kept.push(clause.trim());
      }
      if (!kept.length) continue;
      if (moved.length && kept.length === 1 && /^(?:but |and )?that (?:was|is) not (?:a study|research) (?:of|on)\b/i.test(kept[0])) continue;
      let rebuilt = kept.join("; ");
      if (!/[.!?]$/.test(rebuilt) && /[.!?]$/.test(sentence.trim())) rebuilt += sentence.trim().slice(-1);
      keptSentences.push(rebuilt);
    }
    return keptSentences.join(" ");
  }).filter(Boolean);
  let nextSummary = paragraphs.join("\n\n").trim();
  const pointer = sentenceChunks(draft.summary).find(s => /Explore the science/i.test(s) && /related|different synthetic|injected gastric/i.test(s));
  if (moved.length && pointer && !/Explore the science/i.test(nextSummary)) {
    nextSummary = nextSummary ? `${nextSummary}\n\n${pointer}` : pointer;
  }
  if (nextSummary.length < 20) nextSummary = draft.summary;

  let nextScience = science ? [...science] : [];
  const relatedIndexes = nextScience.flatMap((s, i) => (isRelatedScienceSection(s, relatedBody) ? [i] : []));
  if (!relatedIndexes.length) nextScience = [...draftRelated.map(s => ({ ...s })), ...nextScience];
  else if (relatedIndexes.length > 1) {
    // Keep one related-preparation section: the most specific one, preferring a cited finding.
    const best = relatedIndexes.reduce((a, b) => (relatedSectionScore(nextScience[b]) > relatedSectionScore(nextScience[a]) ? b : a));
    nextScience = nextScience.filter((_, i) => !relatedIndexes.includes(i) || i === best);
  }
  if (moved.length) {
    const index = nextScience.findIndex(s => isRelatedScienceSection(s, relatedBody));
    if (index < 0) nextScience.unshift({ heading: RELATED_HEADING, body: draftRelated[0].body });
  }
  return { summary: nextSummary, science: nextScience.length ? nextScience : science };
}

/** A science section that reports related-preparation research, whatever heading the model chose. */
function isRelatedScienceSection(section: AnswerSection, relatedBody: string): boolean {
  if (section.heading === RELATED_HEADING) return true;
  if (/brochure|patent/i.test(section.heading ?? "")) return false;
  if (/\brelated\b/i.test(section.heading ?? "") && /\b(?:preparations?|complex(?:es)?|polypeptides?|peptides?|tissue)/i.test(section.heading ?? "")) return true;
  return describesRelatedFinding(section.body, relatedBody) && /\brelated\b/i.test(section.body);
}

function relatedSectionScore(section: AnswerSection): number {
  return (/\[\d+\]/.test(section.body) ? 100 : 0) + section.body.length;
}

const BROCHURE_HEADING = "Manufacturer brochure report";

/**
 * The curated manufacturer brochure note is part of a product's evidence.
 * When the live model writes its own Explore the science sections, keep that note.
 */
function keepBrochureNote(science: AnswerSection[] | undefined, draft: PeppyResponse): AnswerSection[] | undefined {
  const notes = (draft.learnMore ?? []).filter(s => s.heading === BROCHURE_HEADING);
  if (!notes.length) return science;
  const next = science ? [...science] : [];
  for (const note of notes) {
    if (next.some(s => s.heading === BROCHURE_HEADING || /manufacturer(?:'s)? 2022 brochure/i.test(s.body))) continue;
    const made = next.findIndex(s => s.heading === "How it's made");
    if (made >= 0) next.splice(made, 0, { ...note });
    else next.push({ ...note });
  }
  return next;
}

/**
 * A manufacturer brochure can report observations of the product itself, so "published research"
 * shouldn't be denied outright. Say peer-reviewed research instead.
 */
function qualifyPublishedResearch(summary: string, draft: PeppyResponse): string {
  if (!(draft.learnMore ?? []).some(s => s.heading === BROCHURE_HEADING)) return summary;
  return summary.replace(
    /\bPublished (research|studies|trials) (on|about|of) ([A-Z][\w-]*(?: itself)?) (has|have) not been identified\b/g,
    "Peer-reviewed $1 $2 $3 $4 not been identified in the literature reviewed"
  );
}

export function validateLlmAnswer(input: {
  raw: string | Record<string, unknown>;
  analysis: Analysis;
  sources: PeppySourceCard[];
  candidates: PeppyProductSuggestion[];
  catalog: Map<string, PeppyProduct>;
  draft: PeppyResponse;
}): { response: PeppyResponse; report: ValidationReport } | null {
  const { analysis, sources, candidates, catalog, draft } = input;
  const data =
    typeof input.raw === "string" ? parseLlmJson(input.raw) : input.raw;
  if (!data) return null;

  const report: ValidationReport = {
    droppedSources: [],
    droppedProducts: [],
    rewrittenProductCopy: 0,
    removedSentences: 0,
    removedInterventions: 0,
  };
  const names = Array.from(catalog.values()).map(p => p.name);

  // Summary (required).
  const summaryClean = sanitizeAnswerProse(
    clampSentences(customerWording(str(data.summary)), 3200),
    names
  );
  report.removedSentences += summaryClean.removed;
  const summaryScoped = withoutInterventionAdvice(summaryClean.text);
  report.removedInterventions! += summaryScoped.removed;
  const productIntent = draft.productIntent ?? productIntentFor(analysis.message, analysis.history, analysis.continuation);
  const knownIds = new Set(sources.flatMap(s => [s.pmid, s.doi?.toLowerCase()].filter((x): x is string => !!x)));
  const modelIds = arr(data.sourceIds).map(str);
  const modelSources = modelIds.map(id => sources.find(s => s.id === id));
  const neutral = (text: string) => {
    const grounded = withoutUnknownReferences(text, knownIds);
    report.removedSentences += grounded.removed;
    const attributed = withoutMisattribution(grounded.text, Array.from(catalog.values()), modelSources);
    report.removedSentences += attributed.removed;
    const unbiased = withoutPersonalPreference(attributed.text);
    report.removedSentences += unbiased.removed;
    if (productIntent !== "discovery" || analysis.intent === "dosage" || analysis.mentioned.length) return unbiased.text;
    const educational = withoutPurchaseNudge(unbiased.text, candidates.map(c => c.product.name));
    report.removedSentences += educational.removed;
    return educational.text;
  };
  summaryClean.text = neutral(summaryScoped.text);
  if (summaryClean.text.length < 20) return null;
  // No invented doses: in a dosing turn every number must come from a verified product field.
  let summaryFromDraft = false;
  if (analysis.intent === "dosage" && !numbersAreVerified(summaryClean.text, analysis.mentioned)) {
    summaryClean.text = draft.summary;
    summaryFromDraft = true;
    report.removedSentences += 1;
  }

  // Sections.
  let sections: AnswerSection[] = [];
  for (const item of arr(data.sections).slice(0, 5)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const body = sanitizeAnswerProse(clampText(customerWording(str(rec.body)), 1400), names);
    report.removedSentences += body.removed;
    const scoped = withoutInterventionAdvice(body.text);
    report.removedInterventions! += scoped.removed;
    body.text = neutral(scoped.text);
    if (!body.text) continue;
    const heading = clampText(str(rec.heading), 80);
    sections.push(
      heading && !BANNED_TERMS.test(heading)
        ? { heading, body: body.text }
        : { body: body.text }
    );
  }
  // "Learn more": deeper science, same prose filters as sections.
  const learnMore: AnswerSection[] = [];
  for (const item of arr(data.learnMore).slice(0, 4)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const body = sanitizeAnswerProse(clampText(customerWording(str(rec.body)), 1400), names);
    report.removedSentences += body.removed;
    const scoped = withoutInterventionAdvice(body.text);
    report.removedInterventions! += scoped.removed;
    const text = neutral(scoped.text);
    if (!text) continue;
    const heading = clampText(str(rec.heading), 80);
    learnMore.push(
      heading && !BANNED_TERMS.test(heading) ? { heading, body: text } : { body: text }
    );
  }

  if (
    analysis.intent === "dosage" &&
    draft.sections[0]?.heading === "Manufacturer's directions"
  ) {
    sections = [
      draft.sections[0],
      ...sections.filter(
        s => !/direction|how to take|dos(e|age)/i.test(s.heading ?? "")
      ),
    ];
  }

  // Citations: only ids we retrieved.
  const byId = new Map(sources.map(s => [s.id, s]));
  const research: PeppySourceCard[] = [];
  for (const id of arr(data.sourceIds)) {
    const key = str(id);
    const src = byId.get(key);
    if (!src) {
      if (key) report.droppedSources.push(key);
      continue;
    }
    if (!research.includes(src)) research.push(src);
  }
  // Only studies the model attached to a statement; never the retrieved set by default.
  const modelResearch = summaryFromDraft ? draft.research : research.slice(0, PEPPY_LIMITS.maxSources);
  // Built-in science fills in only when the model gave none and the question is a fresh one.
  const useDraftScience =
    !analysis.continuation &&
    !analysis.history.length &&
    !(analysis.topics[0]?.id === "digestion" && /\b(?:peptides?)\b/i.test(analysis.message) && /\b(?:oral\w*|by mouth|survive|absorb\w*)\b/i.test(analysis.message));
  const draftScienceIds = useDraftScience
    ? (draft.learnMore ?? []).flatMap(s => Array.from(s.body.matchAll(/\[(\d+)\]/g), m => draft.research[Number(m[1]) - 1]))
    : [];
  const finalResearch = [...modelResearch];
  for (const s of draftScienceIds) if (s && !finalResearch.some(f => f.id === s.id)) finalResearch.push(s);

  // Inline [n] markers refer to positions in the model's sourceIds; renumber them to
  // the validated list and drop any that point at a rejected or missing source.
  const rawIds = arr(data.sourceIds).map(str);
  const fromModel = (text: string) =>
    normalizeCitationText(
      remapCitationMarkers(text, n => {
        const src = byId.get(rawIds[n - 1] ?? "");
        const at = src && research.length && !summaryFromDraft ? modelResearch.indexOf(src) : -1;
        return at >= 0 ? at + 1 : null;
      }),
      modelResearch
    );
  // Draft markers index the draft's own research list.
  const fromDraft = (text: string) =>
    remapCitationMarkers(text, n => {
      const id = draft.research[n - 1]?.id;
      const at = id ? finalResearch.findIndex(s => s.id === id) : -1;
      return at >= 0 ? at + 1 : null;
    });
  const summaryText = summaryFromDraft ? fromDraft(summaryClean.text) : fromModel(summaryClean.text);

  // Products: candidates only, guards respected, claim-filtered copy.
  const products: PeppyProductSuggestion[] = [];
  const candidateById = new Map(candidates.map(c => [c.product.id, c]));
  if (analysis.productsAllowed) {
    for (const item of arr(data.products)) {
      if (products.length >= PEPPY_LIMITS.maxProducts) break;
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const id = str(rec.id);
      const candidate = candidateById.get(id);
      const product = catalog.get(id);
      if (
        !candidate ||
        !product ||
        !product.inStock ||
        products.some(p => p.product.id === id)
      ) {
        if (id) report.droppedProducts.push(id);
        continue;
      }
      let why = withoutLinks(clampText(customerWording(str(rec.why)), 240));
      if (!why || !isCompliantProductCopy(why) || !isSoundCardCopy(why, product)) {
        report.rewrittenProductCopy++;
        why = candidate.why;
      } else {
        why = cardRelevance(why);
      }
      let evidenceNote = withoutLinks(clampText(customerWording(str(rec.evidenceNote)), 240));
      if (!evidenceNote || !isCompliantEvidenceNote(evidenceNote)) {
        report.rewrittenProductCopy++;
        evidenceNote = candidate.evidenceNote;
      }
      if (
        !isCompliantProductCopy(why) ||
        !isCompliantEvidenceNote(evidenceNote)
      ) {
        report.droppedProducts.push(id);
        continue;
      }
      // Card facts (tissue line, family, verified protocol) come only from our candidate, never the model.
      products.push({
        product,
        why,
        evidenceNote,
        tissue: candidate.tissue,
        family: candidate.family,
        protocol: candidate.protocol,
        research: candidate.research,
        alternatives: candidate.alternatives,
      });
    }
    // A dosing answer keeps the card for the product whose directions are shown.
    if (draft.dosingFacts && products.length === 0) {
      products.push(...draft.products.filter(p => candidateById.has(p.product.id) && catalog.get(p.product.id)?.inStock));
    }
    // Discovery cards come from verified catalog associations, so a model that omits them doesn't hide them.
    if (productIntent === "discovery" && !analysis.guards.disease && !analysis.safetyKind && analysis.intent !== "dosage") {
      const related = draft.products.filter(p => candidateById.has(p.product.id) && catalog.get(p.product.id)?.inStock);
      if (products.length === 0 || draft.productIntent === "discovery") {
        for (const p of related) {
          if (products.length >= PEPPY_LIMITS.maxProducts) break;
          if (!products.some(x => x.product.id === p.product.id)) products.push(p);
        }
      }
    }
  } else {
    for (const item of arr(data.products)) {
      const id =
        item && typeof item === "object"
          ? str((item as Record<string, unknown>).id)
          : "";
      if (id) report.droppedProducts.push(id);
    }
  }

  const evidenceNoteRaw = clampText(customerWording(str(data.evidenceNote)), 260);
  const evidenceNote =
    evidenceNoteRaw &&
    isCompliantEvidenceNote(evidenceNoteRaw) &&
    !BANNED_TERMS.test(evidenceNoteRaw)
      ? evidenceNoteRaw
      : draft.evidenceNote;

  // A follow-up chip is a single question; drop anything the model appends after it.
  const followUps = cleanList(data.followUps, 1, 200).map(q => customerWording(q).replace(/\s+Why or why not\?$/i, "").replace(/^([^?]+\?)\s+\S[\s\S]*$/, "$1"));
  let suggestions = cleanList(
    data.suggestions,
    PEPPY_LIMITS.maxSuggestions,
    90
  );
  if (suggestions.length < 2) {
    const have = new Set(suggestions.map(normalizeForMatch));
    suggestions = [
      ...suggestions,
      ...draft.suggestions.filter(s => !have.has(normalizeForMatch(s))),
    ].slice(0, PEPPY_LIMITS.maxSuggestions);
  }

  const science = meaningfulScience(learnMore, summaryText);
  // No outbound links in model prose; TSP only as a plain-text name; never the supplier's site.
  const plainSections = (list: AnswerSection[]) =>
    list
      .map(x => {
        const heading = x.heading ? withoutLinks(x.heading) : "";
        return heading ? { heading, body: withoutLinks(x.body) } : { body: withoutLinks(x.body) };
      })
      .filter(x => x.body);

  // A general product question that names no symptom shouldn't be followed up as if it did.
  const generalGoal = analysis.intent === "product-finding" && !analysis.continuation && !analysis.safetyKind &&
    !Object.values(analysis.guards).some(Boolean) && !/\b(?:i'm|i am|i've|i have|i feel|my|symptoms?|fatigue|tired\w*|pain\w*|problems?|issues?|trouble|low)\b/i.test(analysis.message);
  let finalScience = science.length
    ? plainSections(science).map(s => ({ ...s, body: fromModel(s.body) }))
    : useDraftScience ? draft.learnMore?.map(s => ({ ...s, body: fromDraft(s.body) })) : undefined;
  const placed = keepRelatedResearchInScience(
    withoutLinks(summaryText) || fromDraft(draft.summary),
    finalScience,
    draft
  );
  const finalSummary = qualifyPublishedResearch(placed.summary, draft);
  finalScience = keepBrochureNote(placed.science, draft);
  const cited = citedSourcesOnly([finalSummary, ...(finalScience ?? []).map(s => s.body)], finalResearch);

  return {
    response: {
      mode: "llm",
      summary: cited.passages[0],
      sections: plainSections(sections).map(s => ({ ...s, body: stripCitationMarkers(s.body) })),
      learnMore: finalScience?.map((s, i) => ({ ...s, body: cited.passages[i + 1] })),
      research: cited.sources,
      evidenceNote: evidenceNote && !(evidenceNote === draft.evidenceNote && evidenceNote.startsWith("Unreviewed search results") && !cited.sources.some(s => s.origin === "pubmed-live"))
        ? withoutLinks(evidenceNote)
        : undefined,
      safety: draft.safety,
      // Verified manufacturer directions stay visible above the answer.
      ...(draft.dosingFacts ? { dosingFacts: draft.dosingFacts } : {}),
      followUps: followUps.map(withoutLinks).filter(q => q && !(generalGoal && SYMPTOM_FOLLOW_UP.test(q))),
      suggestions: suggestions.map(withoutLinks).filter(Boolean),
      products,
      productIntent,
      showDisclaimer: draft.showDisclaimer || products.length > 0,
      topics: draft.topics,
    },
    report,
  };
}

const PROSE_REFERENCE = /\bPMID:?\s*(\d{5,9})\b|\b(10\.\d{4,9}\/[^\s,;)\]]+)/gi;

/** Drops sentences that cite a PMID or DOI that isn't one of the retrieved sources. */
export function withoutUnknownReferences(text: string, known: ReadonlySet<string>): { text: string; removed: number } {
  let removed = 0;
  const out = text
    .split(/\n{2,}/)
    .map(para =>
      para
        .split("\n")
        .map(line =>
          sentenceChunks(line)
            .filter(sentence => {
              const unknown = Array.from(sentence.matchAll(PROSE_REFERENCE)).some(m =>
                !known.has(m[1] ?? m[2].replace(/[.!?]+$/, "").toLowerCase())
              );
              if (unknown) removed++;
              return !unknown;
            })
            .join(" ")
        )
        .filter(l => l.trim())
        .join("\n")
    )
    .filter(p => p.trim())
    .join("\n\n");
  return { text: removed ? out : text, removed };
}

/** Rewrites "[2]" / "[1, 3]" markers via `map` (null drops that number; empty markers vanish). */
export function remapCitationMarkers(
  text: string,
  map: (n: number) => number | null
): string {
  return text
    .replace(/\[\[([^|\]]+)\|\s*(\d+(?:\s*,\s*\d+)*)\s*\]\]/g, "$1 [$2]")
    .replace(/\s?\[(\d+(?:\s*,\s*\d+)*)\]/g, (whole, nums: string) => {
      const kept = Array.from(
        new Set(
          nums
            .split(",")
            .map(x => map(Number(x.trim())))
            .filter((x): x is number => x !== null)
        )
      );
      return kept.length ? `${whole.startsWith(" ") ? " " : ""}[${kept.join(", ")}]` : "";
    })
    .trim();
}

/**
 * Pepita answers about peptides/ingredients only (Julia, 2026-10-13): phrases that
 * recommend other treatments or interventions. Cheap and deliberately narrow; red-flag
 * care advice ("see your doctor", "call 911") is never matched.
 */
export const INTERVENTION_ADVICE =
  /\b(CBT(?:-I)?|cognitive[- ]behaviou?ral therapy|first[- ]line|best[- ](?:proven|evidenced|supported) (?:ways?|tools?|steps?|options?|levers?|approach\w*|interventions?)|(?:strongest|biggest) levers?|sleep hygiene|physiotherapy|hormone (?:replacement )?therapy|(?:try|consider|start) (?:regular )?(?:exercise|exercising|meditation|yoga|counsel+ing|therapy|a (?:diet|sleep programme|sleep program))|(?:prescription|prescribed) (?:sleep )?(?:medication|medicine|drug|pill)s?)\b/i;

/** A caution to leave existing prescriptions alone is safety guidance, not a recommendation. */
const KEEP_MEDICATION =
  /\b(?:don[’']?t|do not|never|avoid|shouldn[’']?t|should not)\s+(?:stop\w*|chang\w*|alter\w*|adjust\w*|replac\w*|skip\w*|reduc\w*|discontinu\w*)\b[^.]*\bprescri(?:ption|bed)\b/i;

/** Drops sentences that recommend other interventions; keeps everything else verbatim. */
export function withoutInterventionAdvice(text: string): { text: string; removed: number } {
  let removed = 0;
  const out = text
    .split(/\n{2,}/)
    .map(para =>
      para
        .split("\n")
        .map(line => {
          const kept = sentenceChunks(line).filter(sentence => {
            if (INTERVENTION_ADVICE.test(sentence) && !(KEEP_MEDICATION.test(sentence) && !INTERVENTION_ADVICE.test(sentence.replace(/\bprescri(?:ption|bed)\s+(?:sleep\s+)?(?:medication|medicine|drug|pill)s?\b/gi, "")))) {
              removed++;
              return false;
            }
            return true;
          });
          const joined = kept.join(" ");
          return /^\s*[-•*]\s*$/.test(joined) ? "" : joined;
        })
        .filter(l => l.trim())
        .join("\n")
    )
    .filter(p => p.trim())
    .join("\n\n");
  return { text: out, removed };
}
