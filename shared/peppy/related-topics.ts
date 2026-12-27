/**
 * Related-question and wellness-overlap notes for multi-turn conversations.
 *
 * When a customer asks about one wellness topic and then a DIFFERENT wellness topic, Pepita
 * answers the new question on its own first, then adds a short closing note:
 *   - for curated pairs that are commonly explored together, a structure/function note on the
 *     shared perspective, plus "are these related, or a separate question?";
 *   - for other pairs, just the "related or separate?" question, without inventing a link.
 * If the customer then says the two are related, Pepita gives a short combined overview.
 *
 * Strictly structure/function and educational: never names a disease, never suggests a cause.
 * Runs after the draft / LLM answer in respond.ts so the note is the same in every mode.
 */
import { analyze, relatedProduct, type Analysis } from "./engine.js";
import { isShippingQuestion } from "./shipping.js";
import { TOPICS_BY_ID } from "./topics.js";
import { WELLNESS_OVERLAPS, type WellnessOverlap } from "./wellness-overlaps.js";
import type { PeppyHistoryTurn, PeppyProduct, PeppyResponse } from "./types.js";

/** Body-system / wellness topics. Explainer and meta topics are deliberately excluded. */
export const WELLNESS_TOPIC_IDS: ReadonlySet<string> = new Set([
  "fatigue",
  "sleep",
  "joints",
  "eyes",
  "heart",
  "brain",
  "immune",
  "liver",
  "respiratory",
  "digestion",
  "kidney",
  "men",
  "male-reproductive",
  "women",
  "skin",
  "muscle",
  "thyroid",
  "stress",
  "longevity",
]);

/** Short everyday names used in the closing question. */
export const WELLNESS_TOPIC_NAMES: Readonly<Record<string, string>> = {
  fatigue: "energy",
  sleep: "sleep",
  joints: "joints",
  eyes: "eye health",
  heart: "circulation",
  brain: "memory and focus",
  immune: "immune support",
  liver: "liver",
  digestion: "digestion",
  respiratory: "lungs and airways",
  kidney: "kidney health",
  men: "men's health",
  "male-reproductive": "prostate health",
  women: "women's health",
  skin: "skin",
  muscle: "muscle and recovery",
  thyroid: "thyroid",
  stress: "stress",
  longevity: "healthy ageing",
};

export { WELLNESS_OVERLAPS, type WellnessOverlap };

export const CLINICIAN_NOTE =
  "If you're noticing more than one concern that keeps going, checking in with a healthcare provider is a smart way to rule out underlying medical causes.";

/** Separates the answer from the appended related-question note (the UI splits on it). */
export const RELATED_NOTE_SEPARATOR = "\n\n";

/** Stable phrase that marks an assistant turn that asked whether two topics are related. */
export const RELATED_QUESTION_MARKER = "or is this a separate question?";

export function findOverlap(x: string, y: string): WellnessOverlap | undefined {
  return WELLNESS_OVERLAPS.find(o => (o.a === x && o.b === y) || (o.a === y && o.b === x));
}

const name = (id: string) => WELLNESS_TOPIC_NAMES[id] ?? TOPICS_BY_ID.get(id)?.label ?? id;

export function relatedQuestion(prior: string, current: string): string {
  return "Are your questions about " + name(prior) + " and " + name(current) + " related, " + RELATED_QUESTION_MARKER;
}

const YES =
  /^(?:yes|yeah|yep|yup|sure|correct|definitely|absolutely|of course|they(?:'re| are) (?:related|connected)|both(?: are)?(?: for me| related)?|same (?:person|goal|thing)|connected|related)\b/i;
const NO =
  /^(?:no|nope|nah|not really|separate|different|unrelated|they(?:'re| are) (?:separate|different|not related|unrelated))\b/i;

export type RelatedReply = "yes" | "no" | null;

export function classifyRelatedReply(message: string): RelatedReply {
  const m = message.trim();
  if (NO.test(m)) return "no";
  if (YES.test(m)) return "yes";
  return null;
}

type Catalog = Map<string, PeppyProduct>;

/** The wellness topic a single earlier user message was about, judged on its own. */
function standaloneWellnessTopic(message: string, catalog: Catalog): string | null {
  if (isShippingQuestion(message)) return null;
  const a = analyze({ message, catalog });
  if (a.redFlag || a.safetyKind || a.greeting || a.offTopic || a.shippingQuestion) return null;
  if (a.mentioned.length > 0) return null;
  const first = a.topics[0];
  return first && WELLNESS_TOPIC_IDS.has(first.id) ? first.id : null;
}

/** Earlier user messages, most recent first. */
function previousUserTurns(history: readonly PeppyHistoryTurn[]): string[] {
  return history.filter(h => h.role === "user").map(h => h.content).reverse();
}

function lastAssistantTurn(history: readonly PeppyHistoryTurn[]): string {
  for (let i = history.length - 1; i >= 0; i--) if (history[i].role === "assistant") return history[i].content;
  return "";
}

/** Most recent earlier wellness topic, walking back over short follow-ups but stopping at any other kind of turn. */
function priorWellnessTopic(history: readonly PeppyHistoryTurn[], catalog: Catalog): string | null {
  for (const msg of previousUserTurns(history)) {
    const topic = standaloneWellnessTopic(msg, catalog);
    if (topic) return topic;
    const a = analyze({ message: msg, catalog });
    const neutralFollowUp =
      !a.redFlag && !a.safetyKind && !a.greeting && !a.shippingQuestion && !isShippingQuestion(msg) &&
      a.mentioned.length === 0 && a.topics.length === 0 && msg.split(/\s+/).length <= 14;
    if (!neutralFollowUp) return null;
  }
  return null;
}

function currentWellnessTopic(analysis: Analysis, response: PeppyResponse): string | null {
  if (
    analysis.continuation ||
    analysis.redFlag ||
    analysis.safetyKind ||
    analysis.greeting ||
    analysis.offTopic ||
    analysis.shippingQuestion ||
    analysis.mentioned.length > 0 ||
    Object.values(analysis.guards).some(Boolean)
  )
    return null;
  if (response.mode === "urgent" || response.safety?.level === "urgent") return null;
  const first = analysis.topics[0];
  if (!first || !WELLNESS_TOPIC_IDS.has(first.id)) return null;
  // The answer must actually be about that topic, not a curated answer about something else.
  if (response.topics.length > 0 && !response.topics.some(t => WELLNESS_TOPIC_IDS.has(t) || t === first.id)) {
    const goldAliases: Record<string, string> = { menopause: "women", prostate: "men" };
    if (!response.topics.some(t => goldAliases[t])) return null;
  }
  return first.id;
}

/** The chat UI shows summary, not sections, so the closing note goes at the end of the summary. */
function appendNote(response: PeppyResponse, body: string): PeppyResponse {
  return { ...response, summary: response.summary.trim() + RELATED_NOTE_SEPARATOR + body };
}

/**
 * Adds the related-question note, or answers a yes/no reply to it. Returns the response unchanged
 * when nothing applies.
 */
export function applyRelatedTopics(
  response: PeppyResponse,
  analysis: Analysis,
  catalog: Catalog
): PeppyResponse {
  const history = analysis.history;
  if (history.length === 0) return response;

  // 1) Reply to a related-question note from the previous assistant turn.
  if (lastAssistantTurn(history).includes(RELATED_QUESTION_MARKER)) {
    const reply = classifyRelatedReply(analysis.message);
    if (reply && !analysis.redFlag && !analysis.safetyKind) {
      const users = previousUserTurns(history);
      const topics: string[] = [];
      for (const msg of users) {
        const t = standaloneWellnessTopic(msg, catalog);
        if (t && !topics.includes(t)) topics.unshift(t);
        if (topics.length === 2) break;
      }
      if (topics.length === 2) {
        const [prior, current] = topics;
        if (reply === "no") {
          return {
            ...response,
            mode: "fallback",
            summary: "Got it, I'll treat " + name(current) + " as a separate question. Ask me anything else about " + name(current) + ", or tell me more about what you're looking for.",
            sections: [],
            research: [],
            products: [],
            followUps: [],
            learnMore: undefined,
            evidenceNote: undefined,
            safety: undefined,
            gold: undefined,
            topics: [current],
          };
        }
        const overlap = findOverlap(prior, current);
        const summary = overlap
          ? overlap.combined.split(/(?<=\.)\s+/)[0] + " " + overlap.overlap
          : "Thanks for confirming. Looking at " + name(prior) + " and " + name(current) + " together, I don't have curated research that directly links them. I can explain the biology of either one.";
        const products = analysis.productsAllowed && !analysis.guards.disease
          ? [relatedProduct(prior, undefined, catalog), relatedProduct(current, undefined, catalog)]
              .filter((c): c is NonNullable<typeof c> => !!c)
              .filter((c, i, all) => all.findIndex(o => o.product.id === c.product.id) === i)
          : [];
        return {
          ...response,
          mode: "fallback",
          summary: summary + " " + CLINICIAN_NOTE,
          sections: [],
          research: [],
          products,
          productIntent: "discovery",
          followUps: [],
          learnMore: undefined,
          evidenceNote: undefined,
          safety: undefined,
          gold: undefined,
          suggestions: ["Which peptides support " + name(prior) + "?", "Which peptides support " + name(current) + "?"],
          topics: [current, prior],
        };
      }
    }
  }

  // 2) New, different wellness topic after an earlier wellness topic.
  const current = currentWellnessTopic(analysis, response);
  if (!current) return response;
  const prior = priorWellnessTopic(history, catalog);
  if (!prior || prior === current) return response;

  if (response.summary.includes(RELATED_QUESTION_MARKER)) return response;
  const overlap = findOverlap(prior, current);
  const question = relatedQuestion(prior, current);
  const body = overlap
    ? overlap.overlap + " " + CLINICIAN_NOTE + " " + question
    : CLINICIAN_NOTE + " " + question;
  return appendNote(response, body);
}
