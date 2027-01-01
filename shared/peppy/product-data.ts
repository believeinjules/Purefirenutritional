/**
 * Verified per-product data layer for Pepita (schema v2). Pepita reads ONE file,
 * product-data.json, built by scripts/build-product-data.ts from:
 *   1. a repo seed with NO dosing (catalog usage text is kept only as an RD `candidate`), and
 *   2. the Research Director's dataset (data/pepita-product-dataset.json), merged when present.
 *
 * RULES
 *  - A field is used only when status === "verified" with a per-product source.
 *  - No generic or template schedule anywhere: shared strings (e.g. one Cytomax line reused for
 *    every product) never become "verified". A schedule needs RD verification for that product.
 *  - Protocol types stay separate: label / manufacturer-protocol / research-regimen.
 *  - Package duration is arithmetic from a verified schedule. Nothing else is derived,
 *    extrapolated between products, or adjusted by age/sex/goal.
 */
import DATA from "./product-data.json" with { type: "json" };
import { BIOREGULATOR_CONSULT_LINE, usesBioregulatorConsult } from "../bioregulator-safety.js";
import { compositionText, getProductFacts } from "../product-facts.js";
import STOREFRONT from "./storefront-directions.json" with { type: "json" };
import { regulatoryDocumentContext, regulatoryDocumentsFor, documentCitation } from "./regulatory-documents.js";

export type FieldStatus = "verified" | "unverified";
export interface DataField {
  status: FieldStatus;
  value: string | null;
  /** Text RD should check (repo catalog, manufacturer claim). Never shown to users. */
  candidate?: string | null;
  source?: string | null;
}

export type ProtocolType = "label" | "manufacturer-protocol" | "research-regimen";
export type Range = [number, number];
export interface Schedule {
  protocolType: ProtocolType;
  /** Pack format this applies to ("20 capsules", "60 capsules"), or null for all formats. */
  format: string | null;
  unit: string;
  unitsPerDose: Range;
  /** Doses on a dosing day. */
  dosesPerDay: Range;
  /** 1 = every day; 3 = once every third day (intermittent). */
  everyNDays: number;
  /** On/off cycling, e.g. 15 days on then a break of at least 10 days (Revifort). */
  cycle?: { onDays: number; offDays: number } | null;
  text: string;
  source: string;
}
export interface PackFormat {
  format: string;
  units: number;
  directions: DataField;
}

export const PRODUCT_DATA_FIELDS = [
  "ingredients",
  "quantities",
  "formulation",
  "labelDirections",
  "food",
  "courseDuration",
  "sizes",
  "sizeDifferences",
  "documentedProtocols",
  "sexSpecificNotes",
  "humanStudyDoses",
  "contraindications",
  "warnings",
] as const;
export type ProductDataFieldName = (typeof PRODUCT_DATA_FIELDS)[number];

export type ProductDataRecord = {
  id: string;
  name: string;
  sourceDocs: string[];
  verifiedOn: string | null;
  productVersion: string | null;
  formats: PackFormat[];
  schedules: Schedule[];
} & Record<ProductDataFieldName, DataField>;
export interface ProductDataFile { schemaVersion: number; note?: string; products: ProductDataRecord[] }

export function emptyRecord(id: string, name: string): ProductDataRecord {
  const r = { id, name, sourceDocs: [], verifiedOn: null, productVersion: null, formats: [], schedules: [] } as unknown as ProductDataRecord;
  for (const f of PRODUCT_DATA_FIELDS) (r as any)[f] = { status: "unverified", value: null };
  return r;
}

// ---------- schedule parsing + duration math (pure, tested) ----------

const WORD: Record<string, number> = { once: 1, one: 1, twice: 2, two: 2, three: 3, four: 4, other: 2, second: 2, third: 3, fourth: 4, fifth: 5 };
const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : WORD[s.toLowerCase()] ?? NaN);

/** Parse printed directions ("1 or 2 capsules 2 times a day", "1 capsule once every 3 days"). Null if unclear. */
export function parseSchedule(text: string): Pick<Schedule, "unit" | "unitsPerDose" | "dosesPerDay" | "everyNDays" | "cycle"> | null {
  const t = text.toLowerCase().replace(/–/g, "-");
  const u = t.match(/(\d+)(?:\s*(?:or|-|to)\s*(\d+))?\s*(capsules?|tablets?|truffles?)\b/);
  if (!u) return null;
  const unitsPerDose: Range = [Number(u[1]), Number(u[2] ?? u[1])];
  const unit = u[3].replace(/s$/, "");
  const every = t.match(/every\s+(\d+|three|other|second|third|fourth|fifth)(?:st|nd|rd|th)?\s+days?/);
  const everyNDays = every ? num(every[1]) : 1;
  const per: number[] = [];
  for (const m of Array.from(t.matchAll(/\b(once|twice|\d+|two|three|four)(?:\s*(?:or|-|to)\s*(\d+|two|three|four))?\s*(?:times?\s*)?(?:a|per)\s+day\b|\b(once|twice)\s+daily\b|\b(\d+)(?:\s*(?:-|to)\s*(\d+))?\s+times\s+daily\b/g))) {
    if (m[1]) { per.push(num(m[1])); if (m[2]) per.push(num(m[2])); }
    else if (m[3]) per.push(num(m[3]));
    else if (m[4]) { per.push(Number(m[4])); if (m[5]) per.push(Number(m[5])); }
  }
  // "3 capsules a day" = one daily amount; "every 3rd day" = one dose on that day.
  if (!per.length && (every || /\b(?:a|per) day\b|\bdaily\b/.test(t))) per.push(1);
  if (!per.length || per.some(Number.isNaN) || Number.isNaN(everyNDays)) return null;
  // "a day" right after the unit means the units are the DAILY total, so 1 dose/day.
  const cyc = t.match(/for (\d+) days\b.*?break (?:of|for) (?:at least )?(\d+) days/);
  const cycle = cyc ? { onDays: Number(cyc[1]), offDays: Number(cyc[2]) } : null;
  return { unit, unitsPerDose, dosesPerDay: [Math.min(...per), Math.max(...per)], everyNDays, ...(cycle ? { cycle } : {}) };
}

/** How many days a pack lasts on a schedule: [shortest, longest], whole days. Handles every-N-day dosing. */
export function packageDurationDays(units: number, s: Pick<Schedule, "unitsPerDose" | "dosesPerDay" | "everyNDays" | "cycle">): Range {
  const most = s.unitsPerDose[1] * s.dosesPerDay[1];
  const least = s.unitsPerDose[0] * s.dosesPerDay[0];
  // Dosing days available × spacing between dosing days, plus any minimum breaks between on-cycles.
  const days = (perDosingDay: number) => {
    const dosingDays = Math.floor(units / perDosingDay);
    const span = dosingDays * s.everyNDays;
    const breaks = s.cycle && dosingDays > 0 ? Math.floor((dosingDays - 1) / s.cycle.onDays) * s.cycle.offDays : 0;
    return span + breaks;
  };
  return [days(most), days(least)];
}

const fmtRange = ([a, b]: Range) => (a === b ? `${a}` : `${a}–${b}`);

// ---------- lookups ----------

const FILE = DATA as unknown as ProductDataFile;
const BY_ID = new Map(FILE.products.map(p => [p.id, p]));

export function getProductData(id: string): ProductDataRecord | undefined {
  return BY_ID.get(id);
}

export function verified(id: string, field: ProductDataFieldName): string | null {
  // Composition has one source for the storefront and Pepita: shared/product-facts.json.
  if (field === "ingredients" && getProductFacts(id)) return compositionText(id);
  const f = BY_ID.get(id)?.[field];
  return f && f.status === "verified" && f.source && f.value && f.value.trim() ? f.value.trim() : null;
}

/** Schedules we may state: only ones with a per-product source. */
export function verifiedSchedules(id: string, type?: ProtocolType): Schedule[] {
  return (BY_ID.get(id)?.schedules ?? []).filter(s => s.source && (!type || s.protocolType === type));
}

export interface StorefrontDirection {
  kind: "manufacturer" | "brochure" | "package" | "confirmed";
  text: string;
  page?: number;
}
const STOREFRONT_BY_ID = STOREFRONT as unknown as Record<string, StorefrontDirection>;

/**
 * Directions exactly as the live product page shows them (manufacturer text, the Cytomax/Cytogen
 * brochure's "Recommendations for use", the package, or Julia-confirmed). Generated from the
 * product-page copy (client/src/data/pdpCopy/pepitaDirections.ts); a sync test keeps them equal.
 * Used when the Research Director's label field is still unverified, so Pepita can give the
 * manufacturer-recommended course instead of refusing (Julia, 2026-11-12).
 */
export function storefrontDirections(id: string): StorefrontDirection | null {
  const d = STOREFRONT_BY_ID[id];
  return d && d.text?.trim() ? d : null;
}

/** Plain-text attribution for a storefront direction (never a link, never a store name). */
export function storefrontSourceLabel(d: StorefrontDirection): string {
  if (d.kind === "brochure") return `manufacturer-recommended, from the Cytomax and Cytogen product brochure${d.page ? ` (p. ${d.page})` : ""}`;
  if (d.kind === "package") return "manufacturer-recommended, as listed on the package";
  if (d.kind === "confirmed") return "manufacturer directions";
  return "manufacturer-recommended";
}

function storefrontShortSource(d: StorefrontDirection): string {
  if (d.kind === "brochure") return `Cytomax and Cytogen product brochure${d.page ? `, p. ${d.page}` : ""}`;
  if (d.kind === "package") return "as listed on the package";
  return "manufacturer";
}

export function verifiedFacts(id: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of PRODUCT_DATA_FIELDS) {
    const v = verified(id, f);
    if (v) out[f] = v;
  }
  if (usesBioregulatorConsult(id)) out.consultation = BIOREGULATOR_CONSULT_LINE;
  const documents = regulatoryDocumentContext(id);
  if (documents.length) out.regulatoryDocuments = documents;
  const registration = getProductFacts(id)?.regulatoryRegistration;
  if (registration) out.storageAndRegistration = {
    storage: registration.storage,
    shelfLife: registration.shelfLife,
    registrationNumber: registration.number,
    note: registration.note,
    sources: registration.sources,
  };
  const cautions = getProductFacts(id)?.ingredientCautions;
  if (cautions?.length) out.ingredientCautions = cautions;
  const store = storefrontDirections(id);
  if (store && !out.labelDirections)
    out.manufacturerRecommendedDirections = { text: store.text, source: storefrontSourceLabel(store) };
  const sch = verifiedSchedules(id);
  if (sch.length) out.schedules = sch.map(s => ({ ...s, packDurations: packDurations(id, s) }));
  return out;
}

function packDurations(id: string, s: Schedule): { format: string; days: string }[] {
  return (BY_ID.get(id)?.formats ?? [])
    .filter(f => f.directions.status === "verified" && (!s.format || s.format === f.format))
    .map(f => ({ format: f.format, days: fmtRange(packageDurationDays(f.units, s)) }));
}

/** Say "Adults" rather than "Adults over 14" / "adults and children older 14 years" (Julia, 2026-10-13). */
export function plainAudience(label: string): string {
  return label
    .replace(/\badults(?:\s+and\s+children)?\s+(?:over|older(?:\s+than)?|from)\s+14(?:\s+years)?(?:\s+old)?\b/gi, "adults")
    .replace(/^adults by /i, "adults take ")
    .replace(/^adults\b/, "Adults");
}

const end = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** Topical cosmetics, whose application instructions need no clinical-regimen caveat. */
export function isCosmeticProduct(id: string): boolean {
  return /\btopical\b|\bcosmetic\b/i.test(getProductFacts(id)?.biologicalTarget ?? "");
}

/** Short dosing answer: exact verified numbers, the product page's manufacturer-recommended text, or a plain "not verified yet". */
export function dosingAnswer(
  id: string,
  name: string,
  packUnits?: number | null
): { text: string; verified: boolean; dose?: string; source?: string } {
  const label = verified(id, "labelDirections");
  const sched = verifiedSchedules(id, "label")[0];
  const store = label ? null : storefrontDirections(id);
  if (store) {
    const dose = end(plainAudience(store.text));
    return {
      verified: true,
      dose,
      source: storefrontSourceLabel(store).replace(/^./, c => c.toUpperCase()),
      text: `Past manufacturer recommendations for ${name} have included: "${dose}" (${storefrontShortSource(store)}; the same text as our product page.) That's the manufacturer's suggested course, not results from clinical trials of this product.`,
    };
  }
  if (!label) {
    return {
      verified: false,
      text: `Follow the directions on your ${name} package. Schedules differ between products, and some aren't taken every day, so I won't guess a schedule here.`,
    };
  }
  const parts = [`The manufacturer's directions for ${name}: ${end(plainAudience(label))}`];
  // Only Zhenoluten displays the directions from its registered annex.
  const registered = id === "zhenoluten" ? regulatoryDocumentsFor(id).find(d => d.evidenceClass === "manufacturer's registered usage instructions") : undefined;
  if (registered) parts[0] = "The registered directions for " + name + ": " + end(plainAudience(label));
  // Endoluten (Pepita-only override): the course length, not pack arithmetic, is the guide.
  const all = sched && id !== "endoluten" ? packDurations(id, sched) : [];
  const mine = all.filter(p => packUnits && p.format.startsWith(`${packUnits}-`));
  const packs = mine.length ? mine : all;
  if (packs.length)
    parts.push(`At that schedule ${packs.map(p => `${mine.length ? "your" : "a"} ${p.format} pack lasts about ${p.days} days`).join(" and ")}.`);
  const proto = verifiedSchedules(id, "manufacturer-protocol")[0];
  if (proto) parts.push(`The manufacturer also documents a separate protocol: ${end(proto.text)}`);
  const sex = verified(id, "sexSpecificNotes");
  if (sex) parts.push(end(sex));
  if (!isCosmeticProduct(id)) parts.push("That's manufacturer guidance, not results from clinical trials of this product.");
  if (registered) {
    parts.push(documentCitation(registered));
    return { verified: true, dose: plainAudience(label), source: documentCitation(registered), text: parts.join(" ") };
  }
  return { verified: true, dose: plainAudience(label), source: "Manufacturer label directions", text: parts.join(" ") };
}

/** Products whose verified (or voiced) schedule is not plain daily dosing: data-driven examples. */
export function nonDailyExamples(): { id: string; name: string; kind: string }[] {
  const out: { id: string; name: string; kind: string }[] = [];
  for (const p of FILE.products) {
    const s = verifiedSchedules(p.id, "label")[0];
    if (s?.cycle) out.push({ id: p.id, name: p.name, kind: `runs in ${s.cycle.onDays}-day blocks with a break of at least ${s.cycle.offDays} days` });
    else if (s && s.everyNDays > 1) out.push({ id: p.id, name: p.name, kind: `is taken once every ${s.everyNDays} days` });
  }
  return out;
}

export function productDataSummary() {
  return {
    products: FILE.products.length,
    verifiedLabelDirections: FILE.products.filter(p => dosingAnswer(p.id, p.name).verified).length,
  };
}
