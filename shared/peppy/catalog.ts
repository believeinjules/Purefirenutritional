/**
 * Catalog adapter for Pepita. Accepts products from Firestore (Admin SDK, server) or the
 * code catalog (client/src/data/products.ts) and exposes only claim-filtered fields.
 */
import {
  BANNED_TERMS,
  DISEASE_TERMS,
  safeBenefits,
  isCompliantProductCopy,
} from "./claims.js";
import { clampText, normalizeForMatch, splitSentences } from "./text.js";
import type { PeppyProduct } from "./types.js";
import { isHiddenProduct } from "../hidden-products.js";
import { resolveFulfillment } from "../fulfillment.js";
import { compositionFor, getProductFacts } from "../product-facts.js";
import { plainAudience, verified } from "./product-data.js";

/** Minimal shape shared by products.ts entries and Firestore product docs. */
export interface RawCatalogProduct {
  id: string;
  name?: unknown;
  description?: unknown;
  category?: unknown;
  priceUSD?: unknown;
  price_usd?: unknown;
  image?: unknown;
  benefits?: unknown;
  ingredients?: unknown;
  usage?: unknown;
  variants?: unknown;
  in_stock?: unknown;
  inStock?: unknown;
  fulfillment?: unknown;
  hidden?: unknown;
  active?: unknown;
}

function toNumber(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string") return parseFloat(v);
  return NaN;
}

function stringList(v: unknown): string[] {
  return Array.isArray(v)
    ? v
        .filter(
          (x): x is string => typeof x === "string" && x.trim().length > 0
        )
        .map(x => x.trim())
    : [];
}

/** First 1–2 claim-compliant sentences of the catalog description. */
export function safeSummary(description: string): string {
  const sentences = splitSentences(description.replace(/®/g, "")).filter(
    s => isCompliantProductCopy(s) && !/available in|capsule|format/i.test(s)
  );
  return clampText(sentences.slice(0, 2).join(" "), 260);
}

/**
 * Pepita keeps up to 24 listed ingredients (Serum №5 lists 16; the old cap of 12 cut it short).
 * For Revilab Anti-A.G.E., the unsourced manufacturer phrase "100x more effective than
 * vitamin E" is dropped from the astaxanthin line (Research Director, Dec 17, 2026).
 */
const MAX_PEPITA_INGREDIENTS = 24;
function pepitaIngredients(id: string, list: string[]): string[] {
  const cleaned =
    id === "revilab-anti-age"
      ? list
          .map(x => x.replace(/\s*\(\s*100\s*[x×]\s*more effective than vitamin E\s*\)/i, "").trim())
          .filter(Boolean)
      : list;
  return cleaned.slice(0, MAX_PEPITA_INGREDIENTS);
}

function verifiedLabel(id: string): string | undefined {
  const v = verified(id, "labelDirections");
  return v ? plainAudience(v) : undefined;
}

function safeUsage(v: unknown): string | undefined {
  if (typeof v !== "string" || !v.trim()) return undefined;
  const kept = splitSentences(v).filter(
    s => !DISEASE_TERMS.test(s) && !BANNED_TERMS.test(s)
  );
  return kept.length ? clampText(kept.join(" "), 300) : undefined;
}

export function toPeppyProduct(raw: RawCatalogProduct): PeppyProduct | null {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!raw.id || !name) return null;
  if (isHiddenProduct(raw)) return null;
  const variants = Array.isArray(raw.variants)
    ? (raw.variants as Record<string, unknown>[])
    : [];
  const firstVariant =
    variants.find(v => v && v.inStock !== false) ?? variants[0];
  let price = toNumber(raw.priceUSD ?? raw.price_usd);
  if (!(price > 0) && firstVariant)
    price = toNumber(firstVariant.priceUSD ?? firstVariant.price_usd);
  if (!(price > 0)) return null;
  const inStock =
    raw.inStock === false || raw.in_stock === false
      ? false
      : variants.length > 0
        ? variants.some(v => v && v.inStock !== false)
        : true;
  return {
    id: raw.id,
    name,
    priceUSD: Math.round(price * 100) / 100,
    image: typeof raw.image === "string" && raw.image ? raw.image : undefined,
    category: typeof raw.category === "string" ? raw.category : "",
    benefits: safeBenefits(stringList(raw.benefits)),
    ingredients: pepitaIngredients(String(raw.id), stringList(raw.ingredients)),
    summary: safeSummary(
      typeof raw.description === "string" ? raw.description : ""
    ),
    // Verified manufacturer directions win over Pure Fire page text (e.g. Endoluten is not a daily schedule).
    usage: safeUsage(verifiedLabel(String(raw.id)) ?? raw.usage),
    inStock,
    fulfillment: resolveFulfillment(String(raw.id), raw.fulfillment),
  };
}

export function buildCatalog(
  raws: readonly RawCatalogProduct[]
): Map<string, PeppyProduct> {
  const map = new Map<string, PeppyProduct>();
  for (const raw of raws) {
    const p = toPeppyProduct(raw);
    if (p) map.set(p.id, p);
  }
  return map;
}

/**
 * Merge Firestore products over the code catalog: Firestore wins field-by-field for
 * products it has; code products fill the gaps (same precedence as the storefront).
 */
export function mergeCatalog(
  code: readonly RawCatalogProduct[],
  firestore: readonly RawCatalogProduct[]
): Map<string, PeppyProduct> {
  const byId = new Map<string, RawCatalogProduct>();
  for (const p of code) byId.set(p.id, p);
  for (const p of firestore) {
    const local = byId.get(p.id);
    const merged: RawCatalogProduct = { ...(local ?? {}), ...p, id: p.id };
    // Composition always comes from shared/product-facts.json, as on the storefront.
    merged.ingredients = compositionFor(p.id, stringList(merged.ingredients));
    if (local && getProductFacts(p.id)?.catalogCopyFromCode) {
      merged.description = local.description;
      merged.benefits = local.benefits;
    }
    byId.set(p.id, merged);
  }
  return buildCatalog(Array.from(byId.values()));
}

/**
 * Normalize text for product-name matching: lower-case, "№"/"No."/"#" before a number become
 * "no", dots and other punctuation become spaces ("Anti-A.G.E." → "anti a g e").
 */
function normalizeNameText(text: string): string {
  // normalizeForMatch lower-cases before NFKD, and NFKD turns "№" into a capital "No",
  // so replace the numero sign first and lower-case again afterwards.
  return normalizeForMatch(text.replace(/№/g, " No. "))
    .toLowerCase()
    .replace(/№\s*(?=\d)/g, " no ")
    .replace(/\bno\.\s*(?=\d)/g, " no ")
    .replace(/#\s*(?=\d)/g, " no ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extra spellings customers use for Revilab products, keyed by product id. */
function revilabAliases(id: string): string[] {
  const mlsl = id.match(/^revilab-(ml|sl)-(\d{1,2})$/);
  if (mlsl) {
    const line = mlsl[1];
    const n = String(Number(mlsl[2]));
    return [
      line + " 0" + n,
      line + "0" + n,
      line + " " + n,
      "revilab " + line + n,
      "revilab " + line + " " + n,
    ];
  }
  if (id === "revilab-anti-age-serum-5")
    return [
      "serum no 5",
      "serum 5",
      "serum no5",
      "serum5",
      "revilab serum 5",
      "revilab serum no 5",
      "anti a g e serum 5",
      "anti a g e serum no 5",
      "anti age serum 5",
      "anti age serum no 5",
      "antiage serum 5",
      "evolution serum 5",
      "evolution serum no 5",
    ];
  if (id === "revilab-anti-age") return ["anti a g e", "anti age", "antiage", "revilab anti age"];
  if (id === "revilab-pro-elements") return ["pro elements"];
  return [];
}

/** Catalog products whose name appears in the text ("Endoluten", "revilab ml 03", "ML 04", "Serum 5"). */
export function findMentionedProducts(
  text: string,
  catalog: Map<string, PeppyProduct>
): PeppyProduct[] {
  const t = " " + normalizeNameText(text) + " ";
  const hits: { p: PeppyProduct; at: number; len: number; spans: { at: number; len: number }[] }[] = [];
  for (const p of Array.from(catalog.values())) {
    const name = normalizeNameText(p.name);
    const variants = new Set([
      name,
      name.replace(/\s+/g, ""),
      normalizeNameText(p.id.replace(/-/g, " ")),
      ...revilabAliases(p.id),
    ]);
    // Common alternate spellings
    if (p.id === "thyreogen") variants.add("tyreogen");
    let best: { at: number; len: number } | null = null;
    const spans: { at: number; len: number }[] = [];
    for (const v of Array.from(variants)) {
      if (v.length < 4) continue;
      let from = 0;
      while (from < t.length) {
        const at = t.indexOf(" " + v + " ", from);
        if (at < 0) break;
        const after = t.slice(at + v.length + 2);
        // Plain "anti-AGE" means the oral Revilab Anti-A.G.E.; "anti-AGE serum" is Serum №5.
        // "10 ml 4 times" is a volume, not Revilab ML 04.
        const volume =
          /^(?:ml|sl)\s?\d/.test(v) && /\d$/.test(t.slice(0, at).trimEnd());
        if (volume) {
          from = at + 1;
          continue;
        }
        const serumInstead =
          p.id === "revilab-anti-age" && /^(?:serum|facial serum)\b/.test(after);
        if (!serumInstead) spans.push({ at, len: v.length });
        if (!serumInstead && (!best || v.length > best.len)) best = { at, len: v.length };
        from = at + 1;
      }
    }
    if (best) hits.push({ p, at: best.at, len: best.len, spans });
  }
  // Prefer longer (more specific) names, then order of appearance.
  hits.sort((a, b) => b.len - a.len || a.at - b.at);
  const seen = new Set<string>();
  // "Mesotel Neo" names only Mesotel Neo, unless Mesotel is also named on its own.
  const inside = (s: { at: number; len: number }, self: PeppyProduct) =>
    hits.some(o => o.p.id !== self.id && o.spans.some(l => l.len > s.len && l.at <= s.at && s.at + s.len <= l.at + l.len));
  return hits
    .filter(h => h.spans.some(s => !inside(s, h.p)))
    .filter(h => (seen.has(h.p.id) ? false : (seen.add(h.p.id), true)))
    .map(h => h.p);
}

/** Simple keyword overlap score used to widen LLM candidate products. */
export function keywordScore(product: PeppyProduct, words: string[]): number {
  if (words.length === 0) return 0;
  const hay = normalizeForMatch(
    [
      product.name,
      product.summary,
      ...product.benefits,
      ...product.ingredients,
    ].join(" ")
  );
  return words.reduce(
    (n, w) => (w.length > 3 && hay.includes(w) ? n + 1 : n),
    0
  );
}
