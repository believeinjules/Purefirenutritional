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
import { analyze, type Analysis } from "./engine.js";
import { isShippingQuestion } from "./shipping.js";
import { TOPICS_BY_ID } from "./topics.js";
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

export interface WellnessOverlap {
  /** Two distinct wellness topic ids from topics.ts (order doesn't matter). */
  a: string;
  b: string;
  /** 1–2 sentences, structure/function only, on how the two are commonly explored together. */
  overlap: string;
  /** Combined structure/function overview when the customer confirms the two are related. */
  combined: string;
}

export const WELLNESS_OVERLAPS: readonly WellnessOverlap[] = [
  {
    a: "sleep",
    b: "fatigue",
    overlap:
      "Sleep and daytime energy are closely linked: the pineal gland's day-night rhythm helps set restorative sleep, and sleep is when the body restores the energy it uses during the day.",
    combined:
      "Sleep and daytime energy are often explored together, starting with sleep as the foundation. The pineal peptide complex Endoluten is studied for supporting the pineal gland's own melatonin rhythm, while energy formulas such as Ensil pair CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "sleep",
    b: "stress",
    overlap:
      "Stress and sleep influence each other: a calm nervous-system tone makes it easier to settle into restorative sleep, and restful sleep supports how the body handles everyday stress.",
    combined:
      "Stress and sleep are often explored together as one daily rhythm: winding down in the evening and supporting the body's everyday stress response during the day. Glandokort is a natural adrenal peptide complex studied for the everyday stress response, and Endoluten is a pineal peptide complex studied for the sleep-wake rhythm.",
  },
  {
    a: "sleep",
    b: "women",
    overlap:
      "Sleep and women's hormonal transitions are often explored together, because changing rhythms around perimenopause and menopause can affect how easily someone falls and stays asleep.",
    combined:
      "Sleep and women's hormonal transitions are often explored together. Zhenoluten is a natural ovarian peptide complex, and Revilab ML 08 and SL 10 are women's formulas for the reproductive and neuroendocrine systems, while Endoluten is the pineal peptide complex studied for the sleep-wake rhythm.",
  },
  {
    a: "sleep",
    b: "brain",
    overlap:
      "Sleep and mental clarity are closely linked: restorative sleep supports the brain processes involved in memory, attention and focus the next day.",
    combined:
      "Sleep and memory or focus are often explored together, starting with sleep quality. Endoluten is the pineal peptide complex studied for the sleep-wake rhythm, while Cerluten and Pinealon are brain peptide complexes studied for supporting brain cell function.",
  },
  {
    a: "sleep",
    b: "longevity",
    overlap:
      "Sleep and healthy ageing are often explored together, because the pineal gland's day-night rhythm is a central part of how the body keeps its daily cycles as it ages.",
    combined:
      "Sleep and healthy ageing share a common thread in the pineal gland. Endoluten is the pineal peptide complex at the centre of many healthy-ageing protocols and is studied for the sleep-wake rhythm.",
  },
  {
    a: "digestion",
    b: "immune",
    overlap:
      "The gut and the immune system are closely connected: a large share of the body's immune cells sit in the gut lining, so digestive comfort and everyday immune balance are often explored together.",
    combined:
      "Digestion and immune support are often explored together through the gut-immune connection. Stamakort is a natural stomach peptide complex, and Vladonix is a natural thymus peptide complex studied for immune function.",
  },
  {
    a: "stress",
    b: "digestion",
    overlap:
      "Stress and digestion are closely linked through the gut-brain connection: everyday stress can change gut motility and digestive comfort.",
    combined:
      "Stress and digestion are often explored together through the gut-brain connection. Glandokort is a natural adrenal peptide complex studied for the everyday stress response, and Stamakort is a natural stomach peptide complex.",
  },
  {
    a: "heart",
    b: "fatigue",
    overlap:
      "Circulation and energy are linked: blood flow delivers oxygen and nutrients to muscles and organs, which the cells use to make energy, including during activity and endurance.",
    combined:
      "Circulation and energy are often explored together. Ventfort is a natural vascular-wall peptide complex, and Ensil pairs CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "heart",
    b: "brain",
    overlap:
      "Circulation and brain function are linked: the brain depends on steady blood flow through small vessels to support attention and memory.",
    combined:
      "Circulation and memory or focus are often explored together through microcirculation. Ventfort is a natural vascular-wall peptide complex, and Cerluten and Pinealon are brain peptide complexes.",
  },
  {
    a: "heart",
    b: "eyes",
    overlap:
      "Circulation and eye health are linked: the retina depends on a steady supply of blood through very small vessels.",
    combined:
      "Eye health and circulation are often explored together through microcirculation. Visoluten is a natural eye-tissue peptide complex, and Revilab ML 03 combines brain, retina and vascular-wall peptides.",
  },
  {
    a: "joints",
    b: "skin",
    overlap:
      "Joints and skin share connective tissue: cartilage, skin, hair and nails all rely on structural proteins such as collagen.",
    combined:
      "Joints and skin, hair and nails are often explored together as connective-tissue support. Sigumir is a cartilage and bone peptide complex, and Prime Peptide Collagen pairs marine collagen with the IPH AEN peptide, vitamin C, copper and biotin.",
  },
  {
    a: "joints",
    b: "muscle",
    overlap:
      "Joints and muscles work together as one movement system: strong, recovered muscles help support and stabilise the joints.",
    combined:
      "Joints and muscle recovery are often explored together as movement support. Sigumir is a cartilage and bone peptide complex, and Gotratix is a natural muscle-tissue peptide complex.",
  },
  {
    a: "thyroid",
    b: "fatigue",
    overlap:
      "The thyroid helps set the pace of metabolism, which influences everyday energy levels, so thyroid support and energy are often explored together.",
    combined:
      "Thyroid support and energy are often explored together through metabolism. Thyreogen is a natural thyroid-gland peptide complex, and Ensil pairs CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "thyroid",
    b: "sleep",
    overlap:
      "Thyroid and sleep are often explored together, because the thyroid's role in setting metabolic pace can influence how rested or energised a person feels.",
    combined:
      "Thyroid support and sleep are often explored together through daily rhythms and metabolism. Thyreogen is a natural thyroid-gland peptide complex, and Endoluten is the pineal peptide complex studied for the sleep-wake rhythm.",
  },
  {
    a: "stress",
    b: "fatigue",
    overlap:
      "Stress and energy are closely linked: ongoing everyday stress draws on the body's reserves, and the adrenal glands are part of the everyday stress response.",
    combined:
      "Stress and energy are often explored together. Glandokort is a natural adrenal peptide complex studied for the everyday stress response, and Ensil pairs CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "women",
    b: "fatigue",
    overlap:
      "Energy and women's hormonal transitions are often explored together, because changing rhythms around perimenopause and menopause can affect daytime energy.",
    combined:
      "Energy and women's hormonal transitions are often explored together. Zhenoluten is a natural ovarian peptide complex, and Revilab ML 08 and SL 10 are women's formulas for the reproductive and neuroendocrine systems.",
  },
  {
    a: "men",
    b: "fatigue",
    overlap:
      "Energy and men's health after 40 are often explored together, because changing rhythms with age can affect daytime energy and stamina.",
    combined:
      "Energy and men's health after 40 are often explored together. Endoluten and Vladonix are the classic Khavinson pairing for healthy ageing, and Ensil pairs CoQ10, L-carnitine and B vitamins, nutrients involved in how cells make energy.",
  },
  {
    a: "liver",
    b: "digestion",
    overlap:
      "The liver and digestion work together: the liver makes bile, which helps break down fats, so liver support and digestive comfort are often explored together.",
    combined:
      "Liver support and digestion are often explored together. Svetinorm is a natural liver peptide complex, and Ovagen is a synthesized complex for the liver and gastrointestinal tract.",
  },
];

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
          ? overlap.combined
          : "Thanks for confirming. Looking at " + name(prior) + " and " + name(current) + " together, it can help to start with the one that matters most to you day to day, then look at the other. Each area has its own tissue-specific peptide complexes, and I can walk you through either one.";
        return {
          ...response,
          mode: "fallback",
          summary: summary + " " + CLINICIAN_NOTE,
          sections: [],
          research: [],
          products: [],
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
