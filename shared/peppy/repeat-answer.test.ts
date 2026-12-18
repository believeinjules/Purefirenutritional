import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { buildCatalog } from "./catalog";
import { analyze } from "./engine";
import { answerPeppy } from "./respond";
import { RELATED_NOTE_SEPARATOR } from "./related-topics";
import { PEPPY_LIMITS, type PeppyHistoryTurn, type PeppyResponse } from "./types";

const catalog = buildCatalog(products as never);

/** Plain-text history entry, same shape the chat pages send (AIAssistant.historyText). */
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

/** Ask each question in turn, carrying the conversation history forward like the browser does. */
async function converse(questions: string[]) {
  const history: PeppyHistoryTurn[] = [];
  const out: { question: string; response: PeppyResponse; continuation: boolean; standalone: PeppyResponse }[] = [];
  for (const q of questions) {
    const { response, analysis } = await answerPeppy({ message: q, history: [...history] }, { catalog });
    const standalone = (await answerPeppy({ message: q }, { catalog })).response;
    out.push({ question: q, response, continuation: analysis.continuation, standalone });
    history.push({ role: "user", content: q });
    history.push({ role: "assistant", content: historyText(response) });
  }
  return out;
}

const key = (r: PeppyResponse) => JSON.stringify([r.summary, r.products.map(p => p.product.id)]);

describe("Pepita repeat-answer bug: a new question gets its own answer", () => {
  it("answers three different topic questions in a row, each on its own subject", async () => {
    const turns = await converse([
      "Joint & connective tissue support?",
      "Which peptides support sleep?",
      "What does peptide research show?",
    ]);
    expect(turns[0].response.topics[0]).toBe("joints");
    expect(turns[1].response.topics[0]).toBe("sleep");
    expect(turns[2].response.topics[0]).toBe("khavinson-evidence");
    expect(new Set(turns.map(t => key(t.response))).size).toBe(3);
  });

  it("answers three different products in a row, each about the product asked", async () => {
    const turns = await converse(["Tell me about Endoluten", "What is Ventfort?", "How do I take Vladonix"]);
    expect(turns[1].response.summary).toMatch(/Ventfort/);
    expect(turns[1].response.summary).not.toMatch(/Endoluten/);
    expect(turns[2].response.summary).toMatch(/Vladonix/);
    expect(turns[2].response.summary).not.toMatch(/Endoluten/);
    expect(new Set(turns.map(t => key(t.response))).size).toBe(3);
  });

  it("answers three different Revilab products in a row", async () => {
    const turns = await converse(["Tell me about Revilab ML 01", "What is Revilab SL 04?", "Tell me about Revilab ML 03"]);
    expect(turns[0].response.summary).toMatch(/Revilab ML 01/);
    expect(turns[1].response.summary).toMatch(/Revilab SL 04/);
    expect(turns[1].response.summary).not.toMatch(/ML 01/);
    expect(turns[2].response.summary).toMatch(/Revilab ML 03/);
    expect(turns[2].response.summary).not.toMatch(/SL 04/);
  });

  it("does not repeat the first answer for short new-topic messages without a question mark", async () => {
    const turns = await converse(["What helps with sleep?", "skin", "what about joints", "and liver?"]);
    const first = key(turns[0].response);
    for (const t of turns.slice(1)) {
      expect(t.continuation, t.question).toBe(false);
      expect(key(t.response), t.question).not.toBe(first);
      expect(t.response.summary, t.question).not.toMatch(/^Thanks/);
      // Same answer the question would get as the first message of a chat.
      // A new wellness topic may add a closing "are these related?" note (related-topics.ts);
      // the answer itself must still be the standalone answer for that question.
      const own = { ...t.response, summary: t.response.summary.split(RELATED_NOTE_SEPARATOR)[0] };
      expect(key(own), t.question).toBe(key(t.standalone));
    }
    expect(turns[1].response.topics[0]).toBe("skin");
    expect(turns[2].response.topics[0]).toBe("joints");
    expect(turns[3].response.topics[0]).toBe("liver");
  });

  it("does not repeat the first answer for questions Pepita has no topic for (e.g. Revilab line, shipping)", async () => {
    const turns = await converse(["What helps with sleep?", "revilab", "revilab preparations", "Do you ship to the UK?", "shipping"]);
    const first = key(turns[0].response);
    for (const t of turns.slice(1)) {
      expect(t.continuation, t.question).toBe(false);
      expect(key(t.response), t.question).not.toBe(first);
      expect(t.response.products.map(p => p.product.id), t.question).not.toContain("endoluten");
      // A new wellness topic may add a closing "are these related?" note (related-topics.ts);
      // the answer itself must still be the standalone answer for that question.
      const own = { ...t.response, summary: t.response.summary.split(RELATED_NOTE_SEPARATOR)[0] };
      expect(key(own), t.question).toBe(key(t.standalone));
    }
  });

  it("treats 'hey pepita' as a greeting instead of repeating the previous answer", async () => {
    const turns = await converse(["What helps with sleep?", "revilab", "hey pepita"]);
    expect(turns[2].response.summary).toMatch(/^Hi, I'm Pepita/);
    for (const g of ["hi pepita", "hello pepita!", "Hey Pepita AI Concierge"]) {
      const { response } = await answerPeppy({ message: g }, { catalog });
      expect(response.summary, g).toMatch(/^Hi, I'm Pepita/);
    }
  });

  it("still treats genuine follow-up replies as continuations of the earlier topic", async () => {
    const cases: [string, string][] = [
      ["I'm always tired", "about 3 months, heavy periods, no meds"],
      ["My knees ache, what could help?", "about 3 months"],
      ["My knees ache, what could help?", "I'm 55 and I run"],
      ["My knees ache, what could help?", "I want to prevent it getting worse"],
      ["What helps with sleep?", "for about 2 weeks"],
      ["What helps with sleep?", "no medicines"],
      ["Which peptides support sleep?", "I'm 60"],
      ["What helps with sleep?", "tell me more"],
      ["Tell me about Endoluten", "how much is it?"],
      ["Tell me about Endoluten", "is it safe?"],
      ["Tell me about Endoluten", "what are the ingredients?"],
    ];
    for (const [prev, reply] of cases) {
      const a = analyze({
        message: reply,
        history: [
          { role: "user", content: prev },
          { role: "assistant", content: "..." },
        ],
        catalog,
      });
      expect(a.continuation, `${prev} -> ${reply}`).toBe(true);
    }
  });

  it("still refines joint picks from remembered details", async () => {
    const turns = await converse(["My knees ache, what could help?", "about 3 months", "I'm 55 and I run"]);
    expect(turns[2].response.summary).toMatch(/^Thanks, that helps: .*55 years old.*3 months/);
    expect(turns[2].response.products[0].product.id).toBe("prime-peptide-joints");
  });

  it("keeps the safety and off-topic guards", async () => {
    const turns = await converse(["What helps with sleep?", "Is it safe during pregnancy?", "what's the weather today"]);
    expect(turns[1].response.summary + turns[1].response.sections.map(s => s.body).join(" ")).toMatch(/pregnan/i);
    expect(turns[2].response.summary).toMatch(/outside what I can help with/);
    const urgent = await converse(["Which peptides support sleep?", "I have chest pain and can't breathe"]);
    expect(urgent[1].response.mode).toBe("urgent");
  });
});
