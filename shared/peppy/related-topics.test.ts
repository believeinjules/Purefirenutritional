import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { buildCatalog } from "./catalog";
import { answerPeppy } from "./respond";
import { DISEASE_TERMS } from "./claims";
import { TOPICS_BY_ID } from "./topics";
import {
  CLINICIAN_NOTE,
  RELATED_NOTE_SEPARATOR,
  RELATED_QUESTION_MARKER,
  WELLNESS_OVERLAPS,
  WELLNESS_TOPIC_IDS,
  WELLNESS_TOPIC_NAMES,
} from "./related-topics";
import { PEPPY_LIMITS, type PeppyHistoryTurn, type PeppyResponse } from "./types";

const catalog = buildCatalog(products as never);

/** Same plain-text history the /ai-assistant page sends. */
function historyText(a: PeppyResponse): string {
  return [
    a.summary,
    ...(a.products.length ? [`Products shown: ${a.products.map(p => p.product.name).join(", ")}`] : []),
    ...(a.followUps.length ? [`Pepita asked: ${a.followUps.join(" ")}`] : []),
    ...a.sections.map(s => `${s.heading ? `${s.heading}: ` : ""}${s.body}`),
  ]
    .join("\n")
    .slice(0, PEPPY_LIMITS.maxHistoryChars);
}

/** Product-page chat panel history (no "Pepita asked" line). */
function panelHistoryText(a: PeppyResponse): string {
  return [a.summary, ...a.sections.map(s => `${s.heading ? `${s.heading}: ` : ""}${s.body}`)]
    .join("\n")
    .slice(0, PEPPY_LIMITS.maxHistoryChars);
}

async function converse(questions: string[], serialize = historyText) {
  const history: PeppyHistoryTurn[] = [];
  const out: { question: string; response: PeppyResponse; standalone: PeppyResponse }[] = [];
  for (const q of questions) {
    const { response } = await answerPeppy({ message: q, history: [...history] }, { catalog });
    const standalone = (await answerPeppy({ message: q }, { catalog })).response;
    out.push({ question: q, response, standalone });
    history.push({ role: "user", content: q });
    history.push({ role: "assistant", content: serialize(response) });
  }
  return out;
}

const ownAnswer = (r: PeppyResponse) => r.summary.split(RELATED_NOTE_SEPARATOR)[0];
const note = (r: PeppyResponse) => r.summary.split(RELATED_NOTE_SEPARATOR).slice(1).join(RELATED_NOTE_SEPARATOR);
const asked = (r: PeppyResponse) => r.summary.includes(RELATED_QUESTION_MARKER);

describe("Pepita related questions: curated overlap pairs", () => {
  const pairs: [string, string, string, string][] = [
    ["What helps with sleep?", "I'm always tired", "sleep", "fatigue"],
    ["I'm stressed and anxious", "What helps with sleep?", "stress", "sleep"],
    ["digestion", "immune support", "digestion", "immune"],
    ["Joint & connective tissue support?", "skin", "joints", "skin"],
    ["menopause", "What helps with sleep?", "women", "sleep"],
  ];
  for (const [first, second, prior, current] of pairs) {
    it(`${prior} -> ${current}: answers the new topic and adds the overlap note`, async () => {
      const turns = await converse([first, second]);
      const t = turns[1];
      expect(t.response.topics[0]).toBe(current);
      expect(ownAnswer(t.response)).toBe(t.standalone.summary);
      expect(ownAnswer(t.response)).not.toBe(turns[0].response.summary);
      expect(asked(t.response)).toBe(true);
      const pair = WELLNESS_OVERLAPS.find(o => [o.a, o.b].includes(prior) && [o.a, o.b].includes(current));
      expect(pair).toBeDefined();
      expect(note(t.response)).toContain(pair!.overlap);
      expect(note(t.response)).toContain(CLINICIAN_NOTE);
    });
  }
});

describe("Pepita related questions: distinct wellness topics without a curated link", () => {
  it("asks whether they are related without inventing a link", async () => {
    const turns = await converse(["Joint & connective tissue support?", "kidneys"]);
    const t = turns[1];
    expect(t.response.topics[0]).toBe("kidney");
    expect(ownAnswer(t.response)).toBe(t.standalone.summary);
    expect(note(t.response)).toBe(
      `${CLINICIAN_NOTE} Are your questions about joints and kidney health related, ${RELATED_QUESTION_MARKER}`
    );
  });

  it("works the same with the product-page panel history", async () => {
    const turns = await converse(["What helps with sleep?", "I'm always tired", "yes they're related"], panelHistoryText);
    expect(asked(turns[1].response)).toBe(true);
    expect(turns[2].response.summary).toMatch(/starting with sleep as the foundation/);
  });
});

describe("Pepita related questions: replies to the related-question note", () => {
  it("'yes, they're related' returns the combined structure/function overview", async () => {
    const turns = await converse(["What helps with sleep?", "I'm always tired", "yes, they're related"]);
    const t = turns[2].response;
    expect(t.summary).toMatch(/Sleep and daytime energy are often explored together/);
    expect(t.summary).toContain(CLINICIAN_NOTE);
    expect(asked(t.response ?? t)).toBe(false);
    expect(t.topics).toEqual(expect.arrayContaining(["sleep", "fatigue"]));
  });

  for (const yes of ["yes", "both are for me", "same person", "they're connected"]) {
    it(`'${yes}' counts as a confirmation`, async () => {
      const turns = await converse(["digestion", "immune support", yes]);
      expect(turns[2].response.summary).toMatch(/gut-immune connection/);
    });
  }

  it("'yes' for an unpaired pair gives a neutral combined reply", async () => {
    const turns = await converse(["Joint & connective tissue support?", "kidneys", "yes"]);
    expect(turns[2].response.summary).toMatch(/Looking at joints and kidney health together/);
    expect(turns[2].response.summary).toContain(CLINICIAN_NOTE);
  });

  for (const no of ["no", "no, separate", "separate questions"]) {
    it(`'${no}' stays on the current topic`, async () => {
      const turns = await converse(["What helps with sleep?", "I'm always tired", no]);
      expect(turns[2].response.summary).toMatch(/^Got it, I'll treat energy as a separate question\./);
      expect(turns[2].response.topics).toEqual(["fatigue"]);
    });
  }

  it("a new question after the note is answered on its own", async () => {
    const turns = await converse(["What helps with sleep?", "I'm always tired", "Do you ship to the UK?"]);
    expect(turns[2].response.summary).toBe(turns[2].standalone.summary);
    expect(turns[2].response.summary).toMatch(/United Kingdom/);
  });

  it("a plain 'yes' without the note is not treated as a confirmation", async () => {
    const turns = await converse(["What helps with sleep?", "yes"]);
    expect(turns[1].response.summary).not.toMatch(/explored together/);
  });
});

describe("Pepita related questions: non-trigger cases", () => {
  const cases: [string, string][] = [
    ["What helps with sleep?", "Do you ship to the UK?"],
    ["What helps with sleep?", "hey pepita"],
    ["What helps with sleep?", "I am pregnant, what helps with energy?"],
    ["What helps with sleep?", "Is it safe to take something for energy with my blood pressure medication?"],
    ["What helps with sleep?", "chest pain and trouble breathing, and I'm tired"],
    ["What helps with sleep?", "tell me more"],
    ["What helps with sleep?", "about 2 weeks"],
    ["What helps with sleep?", "Which peptides support sleep?"],
    ["What helps with sleep?", "Tell me about Endoluten"],
    ["What helps with sleep?", "what's the weather today"],
  ];
  for (const [first, second] of cases) {
    it(`${first} -> ${second}: no related-question note`, async () => {
      const turns = await converse([first, second]);
      expect(asked(turns[1].response)).toBe(false);
    });
  }

  it("does not reach back past a shipping question", async () => {
    const turns = await converse(["What helps with sleep?", "Do you ship to the UK?", "I'm always tired"]);
    expect(asked(turns[2].response)).toBe(false);
  });

  it("does reach back over a short detail follow-up", async () => {
    const turns = await converse(["What helps with sleep?", "about 2 weeks", "I'm always tired"]);
    expect(asked(turns[2].response)).toBe(true);
  });

  it("keeps the shipping answer and the repeat-answer behaviour", async () => {
    const turns = await converse(["What helps with sleep?", "How much does shipping cost to the UK?", "hey pepita"]);
    expect(turns[1].response.summary).toMatch(/\$34/);
    expect(turns[2].response.summary).toMatch(/^Hi, I'm Pepita/);
  });
});

describe("Pepita related questions: data guardrails", () => {
  it("only references wellness topic ids that exist in topics.ts", () => {
    for (const id of WELLNESS_TOPIC_IDS) {
      expect(TOPICS_BY_ID.has(id), id).toBe(true);
      expect(WELLNESS_TOPIC_NAMES[id], id).toBeTruthy();
    }
    for (const o of WELLNESS_OVERLAPS) {
      expect(TOPICS_BY_ID.has(o.a), o.a).toBe(true);
      expect(TOPICS_BY_ID.has(o.b), o.b).toBe(true);
      expect(WELLNESS_TOPIC_IDS.has(o.a), o.a).toBe(true);
      expect(WELLNESS_TOPIC_IDS.has(o.b), o.b).toBe(true);
      expect(o.a).not.toBe(o.b);
    }
    const keys = WELLNESS_OVERLAPS.map(o => [o.a, o.b].sort().join("|"));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("contains no disease, diagnostic or other-store wording", () => {
    const diagnostic = /\b(diagnos\w*|indicat\w*|symptom of|sign of|could be|may be a sign|hypothyroid\w*|anemi\w*|diabet\w*)\b/i;
    const texts = [
      CLINICIAN_NOTE,
      ...WELLNESS_OVERLAPS.flatMap(o => [o.overlap, o.combined]),
      ...Object.values(WELLNESS_TOPIC_NAMES),
    ];
    for (const s of texts) {
      expect(DISEASE_TERMS.test(s), s).toBe(false);
      expect(diagnostic.test(s), s).toBe(false);
      expect(s, s).not.toMatch(/https?:|www\.|\bUS\b/);
    }
  });
});
