/**
 * Pepita's communication style: educational discovery versus explicit recommendation,
 * adaptation to the reader's knowledge, and concise card relevance lines.
 */
import { isCompliantProductCopy } from "./claims.js";
import { stripCitationMarkers } from "./citations.js";
import { answerSentences, answerWordCount } from "./disclosure.js";
import { sentenceChunks } from "./text.js";
import type { AnswerSection, PeppyHistoryTurn } from "./types.js";

export type ProductIntent = "discovery" | "recommendation";
export type ReaderLevel = "beginner" | "general" | "advanced";

const RECOMMENDATION_ASK =
  /\b(?:recommend\w*|suggest(?:ion|ions|ed)?|suggests? (?:a|an|some|something|me|any|products?|peptides?|supplements?)|what (?:should|can|could|would|do) (?:i|we|my \w+|he|she|a \w+) (?:take|buy|try|use|get|start)|(?:which|what) (?:pure fire |of your |of the )?(?:products?|supplements?|peptides?|bioregulators?|formulas?|options?)\b(?! (?:are|is|were|have been) (?:made|studied|used in|found))|(?:something|anything) (?:for|to help|that helps)|what (?:can|could|would|might|will)? ?helps?\b|what helps|what supports|(?:what(?:'s| is)|anything|something) good for|best (?:product|supplement|peptide|thing|option)|(?:what(?:'s| is)|which is) (?:the )?best for|do you (?:have|sell|carry|offer)|is there (?:anything|something|a product|a supplement|a peptide)|options? for|looking for (?:a |an |some )?(?:product|supplement|peptide|formula|something)|i (?:want|need|would like|'d like) to support|i need (?:a |an |some )?(?:product|supplement|peptide)|which one|where (?:do|should) i start)\b/i;

/** Shopping-style topic requests such as "liver support" or "prostate support". */
const SUPPORT_REQUEST = /^[\w\s&'-]{2,40}\bsupport\b[\s?!.]*$/i;

/** Whether the customer explicitly asked for product suggestions. */
export function asksForRecommendation(message: string): boolean {
  const m = message.replace(/[’‘]/g, "'").trim();
  if (/\b(?:does|do|did|is there) (?:the )?(?:research|studies|evidence|science) suggest\b/i.test(m)) return false;
  if (/\b(?:recommended (?:dose|dosage|daily|intake|amount)|(?:dose|dosage) (?:is )?recommended|recommended by (?:the )?(?:fda|who|doctors?))\b/i.test(m)) return false;
  if (RECOMMENDATION_ASK.test(m)) return true;
  return SUPPORT_REQUEST.test(m) && !/^(?:how|why|what|does|do|is|are|can)\b/i.test(m);
}

/** Discovery by default; a follow-up keeps the intent of the question it continues. */
export function productIntentFor(message: string, history: readonly PeppyHistoryTurn[] = [], continuation = false): ProductIntent {
  if (asksForRecommendation(message)) return "recommendation";
  if (continuation) {
    const prior = [...history].reverse().find(h => h.role === "user");
    if (prior && asksForRecommendation(prior.content)) return "recommendation";
  }
  return "discovery";
}

const BEGINNER =
  /\b(?:new to|beginner|newbie|novice|just starting|getting started|never heard|first time|in simple (?:terms|words|language)|simply put|plain (?:english|language|terms)|eli5|explain like|dumb it down|layman|layperson|what does that mean|i don't (?:know|understand) (?:much|anything)|basics)\b/i;
const ADVANCED_SELF =
  /\b(?:i(?:'m| am) a (?:doctor|physician|nurse|pharmacist|researcher|scientist|biologist|biochemist|chemist|clinician|medical student)|as a (?:doctor|physician|nurse|pharmacist|researcher|scientist|biologist|biochemist|chemist|clinician)|i (?:already )?know (?:a lot|quite a bit|the basics|about)|familiar with|technically|technical(?:ly)? (?:detail|explanation)|at the molecular level)\b/i;
const TECHNICAL =
  /\b(?:epigenetic\w*|chromatin|histones?|transcription\w*|methylation|telomerase|telomeres?|pharmacokinetic\w*|bioavailability|mitochondri\w*|senescence|apoptosis|cytokines?|receptor\w*|signall?ing pathways?|proteostasis|autophagy|randomi[sz]ed|placebo[- ]controlled|meta-analys\w*|in vitro|in vivo|double[- ]blind|tsh|thyroxine|hypothalam\w*|circadian|endothelial|fibroblasts?|chondrocytes?|pept1|pept2|oxidative stress|gene expression|molecular mechanism)\b/gi;

/** The reader's demonstrated level of knowledge, from this message and earlier turns. */
export function readerLevel(message: string, history: readonly PeppyHistoryTurn[] = []): ReaderLevel {
  const turns = [...history.filter(h => h.role === "user").map(h => h.content), message].map(t => t.replace(/[’‘]/g, "'"));
  const now = turns[turns.length - 1];
  if (BEGINNER.test(now)) return "beginner";
  const all = turns.join(" ");
  if (ADVANCED_SELF.test(all)) return "advanced";
  const terms = new Set((all.match(TECHNICAL) ?? []).map(t => t.toLowerCase()));
  if (terms.size >= 2 || (terms.size === 1 && /\b(?:epigenetic|chromatin|histone|transcription|methylation|pharmacokinetic|senescence|apoptosis|cytokine|in vitro|in vivo|pept1|pept2)/i.test(all)))
    return "advanced";
  if (turns.some(t => BEGINNER.test(t))) return "beginner";
  return "general";
}

const PREFERENCE =
  /\bI(?:'d| would|'ll| will)? (?:lean|leaning|tend) (?:toward|towards|to)\b|\bI(?:'d| would) (?:personally )?(?:choose|pick|go with|start with|prefer|opt for)\b|\bmy (?:personal )?(?:pick|preference|favou?rite)\b|\bpersonally,? I\b/i;

/** Drops unsupported personal-preference sentences from model prose. */
export function withoutPersonalPreference(text: string): { text: string; removed: number } {
  let removed = 0;
  const out = text
    .split(/\n{2,}/)
    .map(para =>
      sentenceChunks(para)
        .filter(s => {
          if (!PREFERENCE.test(s.replace(/[’‘]/g, "'"))) return true;
          removed++;
          return false;
        })
        .join(" ")
    )
    .filter(p => p.trim())
    .join("\n\n");
  return { text: removed ? out : text, removed };
}

const PURCHASE_NUDGE =
  /\b(?:you (?:should|could|might|may want to|might want to) (?:take|try|buy|use|consider|start)|i (?:would |'d )?(?:recommend|suggest)|(?:consider|try) (?:taking|using|buying)|(?:is|are) (?:a )?(?:great|good|ideal|perfect) (?:choice|option|fit) for you|closest match|worth (?:trying|exploring|considering))\b/i;

/** Keeps discovery answers educational: drops sentences that urge the reader to take or buy a product. */
export function withoutPurchaseNudge(text: string, productNames: readonly string[]): { text: string; removed: number } {
  if (!productNames.length) return { text, removed: 0 };
  const names = productNames.map(n => n.toLowerCase());
  let removed = 0;
  const out = text
    .split(/\n{2,}/)
    .map(para =>
      sentenceChunks(para)
        .filter(s => {
          const lower = s.toLowerCase();
          if (!PURCHASE_NUDGE.test(s.replace(/[’‘]/g, "'")) || !names.some(n => lower.includes(n))) return true;
          removed++;
          return false;
        })
        .join(" ")
    )
    .filter(p => p.trim())
    .join("\n\n");
  return { text: removed ? out : text, removed };
}

const CARD_OVERRIDES: [RegExp, string][] = [
  [/^A synthesized brain peptide complex.*neuroprotection and oxidative stress/, "Synthetic short peptide associated with the brain and nervous system."],
  [/^The synthesized cartilage tripeptide Ala-Glu-Asp/, "Synthetic short peptide associated with cartilage and connective tissue."],
  [/^Pineal gland peptides, researched for supporting the gland's own night-time melatonin rhythm/, "Natural pineal gland peptide complex associated with the body's daily rhythm."],
  [/^A natural peptide complex from cartilage and bone tissue/, "Natural cartilage and bone peptide complex for joint support."],
  [/^Pairs the IPH AEN and IPH ESM/, "Peptide complexes with glucosamine, MSM and PEA for daily joint support."],
  [/^Built around the IPH AGAP tetrapeptide/, "Peptide formula with magnesium, choline, GABA and zinc for focus and memory."],
];

/** Removes catalog-speak and internal codes from a product card's relevance line. */
export function cardRelevance(why: string): string {
  let t = why.replace(/\s+/g, " ").trim();
  t = sentenceChunks(t)[0] ?? t;
  t = t
    .replace(/^Pure Fire's closest product:\s*/i, "")
    .replace(/^A Khavinson (?:Cytomax|Cytogen):\s*/i, "")
    .replace(/^A Prime Peptide formulation\s+pairing\s+/i, "Pairs ")
    .replace(/^A Prime Peptide formulation\s+/i, "")
    .replace(/;?\s*the catalog (?:describes it as|lists it for)\s*/i, ", ")
    .replace(/\s+the catalog describes for\s+/i, " for ")
    .replace(/^The catalog's foundational\s+/i, "")
    .replace(/\s*\((?:AA|AC|A)-\d+\)/g, "")
    .replace(/\s*\(complex AC-\d+\)/g, "")
    .replace(/\s*\(cytogen\)/i, "")
    .replace(/, believed to support\b/i, ", intended to support")
    .replace(/\s+from the Prime Peptide line/i, "")
    .replace(/\s+from the Khavinson tradition/i, "");
  t = t.charAt(0).toUpperCase() + t.slice(1);
  const override = CARD_OVERRIDES.find(([re]) => re.test(t));
  if (override) return override[1];
  t = t.replace(/^A Khavinson peptide bioregulator (?:associated with|for) /, "Khavinson peptide associated with ");
  // Keep the line short enough to read on a compact card.
  if (answerWordCount(t) > 14) {
    const cut = t.split(/, (?:intended to|positioned for|traditionally|which)\b| for (?:[\w-]+ ){0,3}(?:support|function|upkeep)\b/)[0];
    if (answerWordCount(cut) >= 5) t = cut;
  }
  if (answerWordCount(t) > 16) {
    const [cut, ...rest] = t.split(/;\s+|\s+—\s+/);
    const caveat = rest.join(" ");
    if (/not established/i.test(caveat)) t = `${cut.split(",")[0]}; ${caveat}`;
    else if (answerWordCount(cut) >= 5) t = cut;
  }
  t = t.replace(/[,;:\s]+$/, "");
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (!/[.!?]$/.test(t)) t += ".";
  return isCompliantProductCopy(t) ? t : why;
}

const contentWords = (s: string) =>
  new Set(stripCitationMarkers(s).toLowerCase().match(/[a-z]{4,}/g) ?? []);

/** Keeps only "Explore the science" sections that add something the answer didn't already say. */
export function meaningfulScience(sections: readonly AnswerSection[] | undefined, summary: string): AnswerSection[] {
  const shown = contentWords(summary);
  const shownSentences = new Set(answerSentences(summary).map(s => stripCitationMarkers(s).toLowerCase()));
  return (sections ?? []).filter(sec => {
    const body = sec.body.trim();
    if (answerWordCount(body) < 10) return false;
    if (answerSentences(body).every(s => shownSentences.has(stripCitationMarkers(s).toLowerCase()))) return false;
    const words = Array.from(contentWords(body));
    const fresh = words.filter(w => !shown.has(w)).length;
    return words.length > 0 && fresh / words.length >= 0.3;
  });
}

/** Whether a question asks how two subjects relate. */
export const RELATION_ASK =
  /\b(?:relationship|relation|(?<![-\w])related|relate|relates|connection|connected|connects?|link(?:ed|s)? between|linked|interplay|crosstalk)\b/i;

export function isPinealThyroidQuestion(message: string): boolean {
  return (
    /\b(?:pineal|epiphys\w*|melatonin)\b/i.test(message) &&
    /\bthyroid\b/i.test(message) &&
    (RELATION_ASK.test(message) || /\b(?:affect\w*|influenc\w*|impact\w*|interact\w*|and|vs)\b/i.test(message))
  );
}

const SOURCE_NOUN = "(?:sources?|references?|citations?|context|materials?|notes|information)";
const INTERNAL_ADJ = "(?:supplied|provided|given|retrieved|listed|cited|referenced|curated|attached|included)";
const HERE = "(?:available|listed|provided|supplied|given|shown|included|cited) (?:here|to me|in (?:the |this )?(?:context|prompt))";

const SOURCE_PHRASE = new RegExp(
  "\\b(?:(?:in|from|among|within|across|by|according to) )?(?:" +
    "(?:the |these |those |our )?" + INTERNAL_ADJ + " " + SOURCE_NOUN +
    "|(?:the |these |those )?(?:available|current) (?:sources|references)" +
    "|(?:the |these |those )?(?:sources?|references?|studies|research|information|evidence|data) " + HERE +
    "|(?:the|these|those) sources" +
    ")\\b",
  "gi"
);

const PLURAL_VERBS: Record<string, string> = {
  do: "does", are: "is", have: "has", were: "was", "don't": "doesn't", "aren't": "isn't", "haven't": "hasn't", "weren't": "wasn't",
};

/** Rewrites internal retrieval language ("the supplied sources") into plain customer wording. */
export function customerWording(text: string): string {
  if (!text) return text;
  return text
    .replace(/\b(t)he (?:research|evidence|studies|sources) here\b/gi, (_m, t: string) => t + "he research I'm aware of")
    .replace(SOURCE_PHRASE, m => {
      const prep = m.match(/^(?:in|from|among|within|across|by|according to) /i)?.[0] ?? "";
      const lead = prep ? (/^(?:among|within|across|from) /i.test(prep) ? (prep[0] === prep[0].toUpperCase() ? "In " : "in ") : prep) : "";
      const noun = !prep && /^[A-Z]/.test(m) ? "The research I'm aware of" : "the research I'm aware of";
      return lead + noun;
    })
    .replace(/\b(research I'm aware of) (do|are|have|were|don't|aren't|haven't|weren't)\b/gi, (_m, a: string, v: string) => a + " " + PLURAL_VERBS[v.toLowerCase()])
    .replace(
/\b(research I'm aware of) ((?:directly |also |only |mainly |mostly )?)(study|report|establish|show|include|address|examine|mention|indicate|suggest|support|cover|provide|describe|identify|contain|discuss|specify|list|offer|demonstrate|test|evaluate|assess|confirm|document|focus|concern|relate)\b/gi,
      (_m, a: string, adv: string, v: string) => a + " " + adv + (/[^aeiou]y$/.test(v) ? v.slice(0, -1) + "ies" : /(?:s|sh|ch|x)$/.test(v) ? v + "es" : v + "s")
    )
    .replace(/\b(n)o (published (?:human |clinical )?(?:trials|studies|research)[^.;]{0,100}?) (?:is|are|was|were) (?:provided|supplied|listed|given|included|identified|described|found|available|cited)(?: here)?(?=[.;,]|$)/gi,
      (_m, n: string, what: string) => (n === "N" ? "There " : "there ") + (/^published (?:human |clinical )?research/i.test(what) ? "is" : "are") + " no " + what)
    .replace(/\b(no|not)\b([^.;]{0,120}?)\b(is|are|was|were) (?:provided|supplied|listed|given|included)\b/gi, (_m, neg: string, mid: string, be: string) =>
      /stud|trial|research|evidence|data|information|detail|mechanism|interaction/i.test(mid) ? neg + mid + be + " known to me" : _m
    )
    .replace(/\b(is|are|was|were)(?:n't| not) (?:provided|supplied|listed|given)\b(?=[.;,]|$| for| in)/gi, (m: string) => m.replace(/(?:provided|supplied|listed|given)$/i, "known to me"))
    .replace(/\bknown to me here\b/gi, "known to me")
    .replace(/\s+(?:listed|provided|supplied|available|given|shown|included|cited) here\b/gi, "")
    .replace(/\bCONTEXT(?:\.\w+)*\b|\bcandidateProducts\b|\bsourceIds\b|\bcuratedNotes\b|\bmentionedProducts\b/g, "the product information");
}
