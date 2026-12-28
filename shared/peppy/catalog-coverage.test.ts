import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { products } from "../../client/src/data/products";
import { HIDDEN_PRODUCT_IDS, isHiddenProduct } from "../hidden-products";
import { withoutMisattribution } from "./attribution";
import { CARD_FINDINGS, cardFindingsFor } from "./card-science";
import { buildCatalog, findMentionedProducts } from "./catalog";
import { customerWording } from "./communication";
import { normalizeCitationText } from "./citations";
import { isCompliantEvidenceNote } from "./claims";
import { pickSources, protocolLine } from "./engine";
import { isCosmeticProduct } from "./product-data";
import { answerPeppy } from "./respond";

const catalog = buildCatalog(products as never);
const visible = Array.from(catalog.values()).filter(p => !isHiddenProduct(p));
const ask = async (message: string) =>
  (await answerPeppy({ message }, { catalog, callLlm: async () => Promise.reject(new Error("offline")) })).response;

describe("catalog-wide Pepita coverage", () => {
  it("covers the visible catalog and leaves hidden products out", () => {
    expect(visible.length).toBeGreaterThan(70);
    for (const id of HIDDEN_PRODUCT_IDS) expect(visible.some(p => p.id === id)).toBe(false);
  });

  it("every card finding is compliant and supported by its cited publication", () => {
    for (const f of CARD_FINDINGS) {
      const [source] = pickSources([f.sourceId]);
      expect(source, f.sourceId).toBeTruthy();
      expect(isCompliantEvidenceNote(f.claim), f.claim).toBe(true);
      expect(normalizeCitationText(f.claim + " [1].", [source]), f.claim).toContain("[1]");
    }
  });

  it.each(visible.map(p => [p.id, p] as const))("answers about %s", async (_id, p) => {
    const r = await ask("What is " + p.name + "?");
    const card = r.products.find(c => c.product.id === p.id);
    expect(card).toBeTruthy();
    expect(p.priceUSD).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(__dirname, "../../client/public", p.image ?? "missing"))).toBe(true);
    expect(r.summary.split(/\s+/).length).toBeLessThanOrEqual(90);
    expect(withoutMisattribution(r.summary, [p], r.research).removed).toBe(0);
    expect(card!.protocol).toBe(protocolLine(p.id));
    if (card!.mechanism) {
      expect(cardFindingsFor(p).map(f => f.claim)).toContain(card!.mechanism.claim);
      expect(card!.mechanism.scope).toMatch(/not this finished product/);
    }
    if (isCosmeticProduct(p.id)) expect(card!.protocol).not.toMatch(/clinically validated/);
  });

  it("names only the product asked about when one name contains another", () => {
    const ids = (text: string) => findMentionedProducts(text, catalog).map(p => p.id);
    expect(ids("What is Mesotel Neo?")).toEqual(["mesotel-neo"]);
    expect(ids("What is Anti-Age Complex NB Activity?")).toEqual(["anti-age-nb-activity"]);
    expect(ids("Mesotel Neo or Mesotel?")).toEqual(["mesotel-neo", "mesotel"]);
  });

  it("keeps evidence notes in plain customer wording", () => {
    expect(customerWording("No published trials of this serum are listed here.")).toBe("There are no published trials of this serum.");
    expect(customerWording("No published research on it is described here.")).toBe("There is no published research on it.");
  });

  it("names the outcome the customer asked about", async () => {
    const r = await ask("Does Zinsil-T help with sleep?");
    expect(r.summary).toMatch(/for sleep/);
  });

  it("gives the serum an ingredient-specific finding for skin", async () => {
    const r = await ask("What is good for skin?");
    const serum = r.products.find(c => c.product.id === "revilab-anti-age-serum-5");
    expect(serum?.mechanism?.source.id).toBe("pmid:27259496");
    expect(serum?.protocol).not.toMatch(/clinically validated/);
  });
});
