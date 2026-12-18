
import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { buildCatalog, findMentionedProducts } from "./catalog";
import { analyze } from "./engine";
import { answerPeppy } from "./respond";
import { PRODUCT_EVIDENCE } from "./topics";
import { RESEARCH_REGISTRY } from "./research-registry";
import { AA_COMPLEXES, REVILAB_DIETARY, aaCodesIn } from "./revilab";
import { PEPPY_LIMITS, type PeppyHistoryTurn, type PeppyResponse } from "./types";

const catalog = buildCatalog(products as never);

const REVILAB_IDS = [
  ...["01", "02", "03", "04", "05", "06", "07", "08", "09"].map(n => "revilab-ml-" + n),
  ...["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"].map(n => "revilab-sl-" + n),
  "revilab-anti-age",
  "revilab-pro-elements",
  "revilab-anti-age-serum-5",
];

const OFF_TOPIC = /outside what I can help with/;

async function ask(message: string, history: PeppyHistoryTurn[] = []) {
  return answerPeppy({ message, history }, { catalog });
}

function text(r: PeppyResponse): string {
  return [r.summary, ...r.sections.map(s => (s.heading ?? "") + "\n" + s.body), r.evidenceNote ?? ""].join("\n");
}

function historyText(a: PeppyResponse): string {
  return [a.summary, ...a.sections.map(s => (s.heading ? s.heading + ": " : "") + s.body)]
    .join("\n")
    .slice(0, PEPPY_LIMITS.maxHistoryChars);
}

async function converse(questions: string[]) {
  const history: PeppyHistoryTurn[] = [];
  const out: { question: string; response: PeppyResponse; standalone: PeppyResponse }[] = [];
  for (const q of questions) {
    const { response } = await ask(q, [...history]);
    const standalone = (await ask(q)).response;
    out.push({ question: q, response, standalone });
    history.push({ role: "user", content: q });
    history.push({ role: "assistant", content: historyText(response) });
  }
  return out;
}

const mentionedIds = (q: string) => findMentionedProducts(q, catalog).map(p => p.id);

describe("Revilab line-level questions", () => {
  it("explains what Revilab is", async () => {
    const { response, analysis } = await ask("What is Revilab?");
    expect(analysis.offTopic).toBe(false);
    expect(analysis.topics[0]?.id).toBe("revilab-line");
    expect(response.summary).toMatch(/Revilab is a line/);
    expect(text(response)).toContain("Revilab ML 01–09");
    expect(text(response)).toContain("Anti-A.G.E.");
    expect(text(response)).not.toMatch(/A\. G\. E/);
  });

  it("compares Revilab ML and SL", async () => {
    const { response, analysis } = await ask("Revilab ML vs SL");
    expect(analysis.topics[0]?.id).toBe("revilab-ml-sl");
    expect(response.summary).toMatch(/differ in form/);
    expect(response.summary).toMatch(/sublingual drops/);
  });

  it("answers which Revilab is for women", async () => {
    const { response, analysis } = await ask("Which Revilab is for women?");
    expect(analysis.topics[0]?.id).toBe("revilab-sex-formulas");
    expect(response.summary).toMatch(/ML 08/);
    expect(response.summary).toMatch(/SL 10/);
  });

  it("answers whether Revilab is animal derived", async () => {
    const { response, analysis } = await ask("Is Revilab animal derived?");
    expect(analysis.topics[0]?.id).toBe("revilab-origin");
    expect(response.summary).toMatch(/synthesized short peptides/);
    expect(response.summary).toMatch(/aren't vegan/);
  });
});

describe("AA peptide-complex codes", () => {
  it("detects AA codes in several spellings", () => {
    expect(aaCodesIn("What does AA-1 mean?").map(a => a.code)).toEqual(["AA-1"]);
    expect(aaCodesIn("aa 07?").map(a => a.code)).toEqual(["AA-7"]);
    expect(aaCodesIn("AA17 and AA-3").map(a => a.code)).toEqual(["AA-17", "AA-3"]);
    expect(aaCodesIn("aa")).toEqual([]);
    expect(AA_COMPLEXES).toHaveLength(17);
  });

  it.each([
    ["What does AA-1 mean?", "AA-1", /Ala-Glu-Asp-Gly/, /Unconfirmed label conflict/],
    ["What is AA-7?", "AA-7", /Lys-Glu-Asp \(KED\)/, /vascular wall/],
    ["What is AA-17?", "AA-17", /carnosine/, /SL 04/],
    ["What is AA-3?", "AA-3", /Lys-Glu/, /unconfirmed/i],
  ])("%s returns the verified glossary entry", async (q, code, seq, extra) => {
    const { response, analysis } = await ask(q);
    expect(analysis.offTopic).toBe(false);
    expect(response.summary).not.toMatch(OFF_TOPIC);
    expect(response.summary.startsWith(code + " is the Revilab peptide complex")).toBe(true);
    expect(response.summary).toMatch(seq);
    expect(response.summary).toMatch(extra);
  });

  it("lists the whole glossary when no specific code is named", async () => {
    const { response } = await ask("What are the AA peptide complexes?");
    expect(text(response)).toContain("AA-17: muscles");
  });
});

describe("Serum №5 matching and ingredients", () => {
  it.each([
    "Revilab Evolution Anti-A.G.E. Serum №5",
    "Revilab Evolution Anti-A.G.E. Serum No. 5",
    "Serum 5",
    "Serum No 5",
    "Serum №5",
    "Anti-AGE Serum 5",
    "Anti-A.G.E. serum no. 5",
    "Revilab Serum 5",
    "Tell me about Serum 5",
  ])("%s matches revilab-anti-age-serum-5", async q => {
    expect(mentionedIds(q)[0]).toBe("revilab-anti-age-serum-5");
    const { response, analysis } = await ask(q);
    expect(analysis.offTopic).toBe(false);
    expect(response.summary).toMatch(/^Revilab Evolution Anti-A\.G\.E\. Serum №5 is/);
  });

  it("keeps all 16 Serum №5 ingredients", async () => {
    const serum = catalog.get("revilab-anti-age-serum-5");
    expect(serum?.ingredients).toHaveLength(16);
    const { response } = await ask("Serum No 5 ingredients");
    const body = text(response);
    for (const ing of serum?.ingredients ?? []) expect(body).toContain(ing);
    expect(body).toContain("Jerusalem artichoke extract");
    expect(body).toContain("Low-molecular-weight hyaluronic acid");
  });
});

describe("short Revilab names", () => {
  it.each([
    ["ML 04", "revilab-ml-04"],
    ["ML04", "revilab-ml-04"],
    ["ml 4", "revilab-ml-04"],
    ["What is ML 09?", "revilab-ml-09"],
    ["SL 01", "revilab-sl-01"],
    ["SL01", "revilab-sl-01"],
    ["SL 10", "revilab-sl-10"],
    ["Pro Elements", "revilab-pro-elements"],
    ["Anti-AGE", "revilab-anti-age"],
    ["anti age", "revilab-anti-age"],
    ["Anti-A.G.E.", "revilab-anti-age"],
  ])("%s matches %s", async (q, id) => {
    expect(mentionedIds(q)[0]).toBe(id);
    const { response, analysis } = await ask(q);
    expect(analysis.offTopic).toBe(false);
    expect(response.summary).not.toMatch(OFF_TOPIC);
    expect(response.products[0]?.product.id).toBe(id);
  });

  it("does not treat volumes in ml as Revilab ML products", () => {
    expect(mentionedIds("10 ml 4 times a day")).toEqual([]);
    expect(mentionedIds("the bottle is 15 ml")).toEqual([]);
  });

  it("does not match unrelated anti-aging wording as Revilab Anti-A.G.E.", () => {
    expect(mentionedIds("anti aging serum")).not.toContain("revilab-anti-age");
    expect(mentionedIds("anti aging serum")).not.toContain("revilab-anti-age-serum-5");
  });
});

describe("Revilab evidence coverage", () => {
  it("has 22 Revilab SKUs, each with PRODUCT_EVIDENCE whose sources resolve", () => {
    expect(REVILAB_IDS).toHaveLength(22);
    const registry = new Set(RESEARCH_REGISTRY.map(s => s.id));
    for (const id of REVILAB_IDS) {
      expect(catalog.has(id), id + " in catalog").toBe(true);
      const ev = PRODUCT_EVIDENCE[id];
      expect(ev, id + " PRODUCT_EVIDENCE").toBeTruthy();
      for (const sid of ev.sourceIds) expect(registry.has(sid), id + " -> " + sid).toBe(true);
    }
    for (const a of AA_COMPLEXES)
      for (const sid of a.sourceIds) expect(registry.has(sid), a.code + " -> " + sid).toBe(true);
  });

  it("has a dietary note for every Revilab SKU", () => {
    for (const id of REVILAB_IDS) expect(REVILAB_DIETARY[id], id).toBeTruthy();
  });

  it("drops the unsourced '100x more effective than vitamin E' phrase from Pepita's Anti-A.G.E. ingredients", async () => {
    expect(catalog.get("revilab-anti-age")?.ingredients.join(" ")).not.toMatch(/100x/i);
    const { response } = await ask("What is in Revilab Anti-A.G.E.?");
    expect(text(response)).not.toMatch(/100x more effective/i);
    expect(text(response)).toContain("Astaxanthin");
  });
});

describe("vegan / animal-origin questions about a named Revilab product", () => {
  it("answers for Revilab ML 09 with its per-product note", async () => {
    const { response } = await ask("Is Revilab ML 09 vegan?");
    expect(response.summary).toMatch(/^Revilab ML 09: /);
    expect(response.summary).toMatch(/synthesized, not animal-tissue extracts/);
    expect(response.summary).toMatch(/chondroitin sulfate/);
    expect(response.summary).toMatch(/HPMC/);
  });

  it("answers for Revilab SL 01 with its per-product note", async () => {
    const { response } = await ask("Is Revilab SL 01 animal derived?");
    expect(response.summary).toMatch(/^Revilab SL 01: /);
    expect(response.summary).toMatch(/bee propolis/);
  });

  it("answers for short names too", async () => {
    const { response } = await ask("Is ML 04 vegan?");
    expect(response.summary).toMatch(/^Revilab ML 04: /);
    expect(response.summary).toMatch(/lactose/);
  });
});

describe("compatibility with shipping, repeat-answer, safety and off-topic guards", () => {
  it("still answers shipping questions from the shipping rules", async () => {
    const uk = (await ask("How much does shipping cost to the UK?")).response;
    expect(uk.summary).toMatch(/\$34 flat/);
    const withProduct = (await ask("Do you ship Revilab ML 09 to the UK?")).response;
    expect(withProduct.summary).toMatch(/United Kingdom/);
    const ca = (await ask("Do you ship to Canada?")).response;
    expect(ca.summary).toMatch(/don't ship to Canada/);
  });

  it("keeps emergency guidance ahead of an AA-code question", async () => {
    const { response } = await ask("chest pain and AA-1");
    expect(response.summary).toMatch(/911/);
  });

  it("still declines unrelated questions", async () => {
    const { response, analysis } = await ask("Who won the football game last night?");
    expect(analysis.offTopic).toBe(true);
    expect(response.summary).toMatch(OFF_TOPIC);
  });

  it("does not repeat the previous answer across Revilab, AA-code and shipping turns", async () => {
    const turns = await converse([
      "What is Revilab?",
      "What is AA-7?",
      "Is Revilab ML 09 vegan?",
      "How much does shipping cost to the UK?",
      "Serum 5",
      "hey pepita",
    ]);
    const summaries = turns.map(t => t.response.summary);
    expect(new Set(summaries).size).toBe(summaries.length);
    for (const t of turns.slice(1)) expect(t.response.summary, t.question).toBe(t.standalone.summary);
    expect(turns[1].response.summary).toMatch(/^AA-7 is/);
    expect(turns[3].response.summary).toMatch(/\$34 flat/);
  });

  it("still treats a real follow-up as a continuation", async () => {
    const first = await ask("What is Revilab?");
    const history: PeppyHistoryTurn[] = [
      { role: "user", content: "What is Revilab?" },
      { role: "assistant", content: historyText(first.response) },
    ];
    const a = analyze({ message: "tell me more", history, catalog });
    expect(a.continuation).toBe(true);
  });
});

