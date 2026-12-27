/**
 * Progressive disclosure for Pepita answers.
 *
 * Length follows the question: simple questions stay short, explanatory ones get room,
 * and detailed science is shown when the customer asks for it. These are guidelines;
 * safety, dosing and store-policy answers are always shown in full.
 */
import { stripCitationMarkers } from "./citations.js";
import { attachTrailingCitations, protectAbbreviations, protectQuotes, restoreAbbreviations } from "./text.js";

export type AnswerDepth = "simple" | "standard" | "complex" | "detailed" | "complete";

/** Target range for the visible answer, in words. */
export const DEPTH_TARGETS: Record<Exclude<AnswerDepth, "complete">, { min: number; max: number }> = {
  simple: { min: 40, max: 80 },
  standard: { min: 80, max: 150 },
  complex: { min: 100, max: 220 },
  detailed: { min: 150, max: 350 },
};

/** Words allowed past the target before the rest moves under "Explore the science". */
const SLACK = 20;

const DETAIL_ASK =
  /\b(?:in (?:more |greater |full |great )?detail|detailed|in[- ]depth|deep(?:er)? dive|go deeper|dig deeper|elaborate|tell me (?:more|everything|all)|explain (?:more|further|fully|everything)|more (?:about|on|info(?:rmation)?|detail)|full (?:explanation|research|science|picture|breakdown)|all the (?:research|studies|science|details)|walk me through|comprehensive|exhaustive|thorough(?:ly)?)\b|^(?:more|learn more|go on|what else|continue)[\s!.?]*$/i;

const EXPLANATORY_ASK =
  /\b(?:how (?:do|does|did|can|would|is|are)\b.{0,40}\b(?:work|works|act|acts|function|affect|influence|interact|regulate|differ|compare|relate)|why\b|mechanism|explain|what happens|how come|difference|differ|compar\w*|relationship|related|relate|connect\w*|link\w*|vs\.?|versus|research|stud(?:y|ies)|evidence|science|scientific|gene|genetic|epigenetic|molecular|cellular|dna|chromatin|signal\w*|pathway|absorb\w*|bioavailab\w*|benefit|pros and cons|should i (?:take|choose|pick|get|buy|use|start)|what can help|good for|something for|i want to support|helps? with|which (?:one|is better|would)|recommend\w*|best\b|what (?:should|can|could) i|help (?:with|for)|support for|is it worth|does .{0,40} work|do .{0,40} work)\b/i;

const COMPLEX_ASK =
  /\b(?:protocol|stack|combine|combining|together|interact\w*|routine|regimen|plan for)\b/i;

export function asksForDetail(message: string): boolean {
  return DETAIL_ASK.test(message.trim());
}

/** How much room a question needs. */
export function questionDepth(message: string, options: { products?: number; intent?: string; comparing?: boolean } = {}): AnswerDepth {
  const m = message.trim();
  if (asksForDetail(m)) return "detailed";
  const words = m.split(/\s+/).filter(Boolean).length;
  const questions = (m.match(/\?/g) ?? []).length;
  if (words >= 35 || questions >= 3 || ((options.products ?? 0) >= 2 && COMPLEX_ASK.test(m)))
    return "complex";
  if (options.comparing || options.intent === "product-finding" || options.intent === "evidence") return "standard";
  if (EXPLANATORY_ASK.test(m) || words >= 14 || questions >= 2 || (options.products ?? 0) >= 2) return "standard";
  return "simple";
}

export function answerWordCount(text: string): number {
  return stripCitationMarkers(text).trim().split(/\s+/).filter(Boolean).length;
}

/** Whole sentences of one paragraph; quoted passages and abbreviations stay intact. */
export function answerSentences(text: string): string[] {
  const safe = protectQuotes(protectAbbreviations(attachTrailingCitations(text.replace(/\s+/g, " ").trim())));
  return safe
    .split(/(?<=[.!?]["”’')\]]*)\s+(?=[^\s])/)
    .map(s => restoreAbbreviations(s).trim())
    .filter(Boolean);
}

/** A sentence the customer should never have to expand to find. */
const SAFETY_SENTENCE =
  /\b(?:911|urgent care|emergency|seek (?:medical )?(?:care|help|attention)|see (?:a|your) (?:doctor|clinician|physician)|checked by a doctor|before any supplement|contraindicat\w*|pregnan\w*|breastfeed\w*|blood thinner\w*|anticoagul\w*|allerg\w*|interact\w* with|not a substitute|isn't a treatment|aren't a treatment|pharmacist|stop (?:taking|using)|consult)\b/i;

export interface DisclosedAnswer {
  /** Paragraphs shown immediately. */
  visible: string[];
  /** Whole sentences moved under "Explore the science". */
  overflow: string;
}

/**
 * Splits an answer into what is shown now and what waits under "Explore the science".
 * Only whole sentences move, the opening sentences always stay, and safety sentences stay visible.
 */
export function discloseAnswer(summary: string, depth: AnswerDepth): DisclosedAnswer {
  const paragraphs = summary
    .split(/\n{2,}/)
    .map(p => p.replace(/^[-•*]\s+/gm, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (paragraphs[0]) paragraphs[0] = paragraphs[0].replace(/^Here's what [^.]*\.\s*/i, "");
  const kept = paragraphs.filter(Boolean);
  if (depth === "complete" || !(depth in DEPTH_TARGETS)) return { visible: kept, overflow: "" };

  const limit = DEPTH_TARGETS[depth].max + SLACK;
  if (answerWordCount(kept.join(" ")) <= limit) return { visible: kept, overflow: "" };

  const visible: string[][] = [];
  const overflow: string[] = [];
  let used = 0;
  let count = 0;
  let full = false;
  for (const para of kept) {
    const shown: string[] = [];
    for (const sentence of answerSentences(para)) {
      const n = answerWordCount(sentence);
      if (!full && (count < 2 || used + n <= DEPTH_TARGETS[depth].max)) {
        shown.push(sentence);
        used += n;
        count++;
      } else if (SAFETY_SENTENCE.test(sentence)) {
        shown.push(sentence);
        full = true;
      } else {
        full = true;
        overflow.push(sentence);
      }
    }
    if (shown.length) visible.push(shown);
  }
  return { visible: visible.map(p => p.join(" ")), overflow: overflow.join(" ") };
}
