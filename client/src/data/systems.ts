/**
 * "Shop by system" taxonomy (Brand Advisor approved names + intros, Oct 2026).
 *
 * Product membership is DERIVED from data that already exists on the site —
 * nothing new is claimed about any product:
 *  - `listed`: the same product lists the homepage "Guided by System" cards
 *    already show for each system (names not in the catalog are skipped).
 *  - Brain & Cognitive Vitality: the homepage card lists Prime Peptide
 *    Brain, Cerluten and Pinealon; the shop filter also includes Mesotel
 *    and Mesotel Ultra (Julia, 2026-11-28). Revilab ML 03 and SL 02 stay
 *    on the Brain & Nervous System browse page via their existing tags.
 *    Mesotel Neo and Mesotel Beauty are not in the filter.
 *  - Longevity & Healthy Aging also includes every product in the existing
 *    "ANTI AGING-LONGEVITY" category.
 *  - Organ & Foundational Support also includes every Cytomax / Cytogen
 *    (20 / 60-capsule organ bioregulators), which the catalog already
 *    describes as matched to one organ or tissue.
 *
 * `intro` is the "Is this for you?" copy. An empty intro is never rendered.
 */
import type { Product } from "@/data/products";

export type ShopSystemId = "brain" | "recovery" | "longevity" | "organ";

export type ShopSystem = {
  id: ShopSystemId;
  name: string;
  /** "Is this for you?" — omitted from the page when empty. */
  intro: string;
  /** Product ids taken from the existing homepage system cards. */
  listed: string[];
  /** Extra membership rule from existing catalog data. */
  includes?: (p: Pick<Product, "id" | "category" | "variants">) => boolean;
};

/** Cytomax / Cytogen organ bioregulators are the products sold as 20 / 60 capsules. */
function isOrganBioregulator(p: Pick<Product, "category" | "variants">): boolean {
  return (
    p.category === "PEPTIDE BIOREGULATORS" &&
    (p.variants ?? []).some((v) => v.id === "20-count") &&
    (p.variants ?? []).some((v) => v.id === "60-count")
  );
}

export const SHOP_SYSTEMS: ShopSystem[] = [
  {
    id: "brain",
    name: "Brain & Cognitive Vitality",
    intro: "Explore formulations focused on focus, memory, and mental clarity.",
    listed: ["prime-peptide-brain", "cerluten", "pinealon"],
    includes: (p) => p.id === "mesotel" || p.id === "mesotel-ultra",
  },
  {
    id: "recovery",
    name: "Recovery & Resilience",
    intro: "Explore formulations focused on physical recovery and resilience.",
    listed: ["gotratix", "chelohart", "revilab-ml-04", "revilab-sl-07"],
  },
  {
    id: "longevity",
    name: "Longevity & Healthy Aging",
    intro: "Explore formulations focused on cellular regulation, healthy aging, and age-related biological processes.",
    listed: ["endoluten", "revilab-anti-age", "gpl-man", "gpl-femme"],
    includes: (p) => p.category === "ANTI AGING-LONGEVITY",
  },
  {
    id: "organ",
    name: "Organ & Foundational Support",
    intro: "Explore formulations focused on a specific organ or system, such as the liver, kidneys, thyroid, or immune system.",
    listed: ["vladonix", "thyreogen", "pielotax", "revilab-ml-06"],
    includes: isOrganBioregulator,
  },
];

/** Single compact Pepita line shown under every category intro. */
export const SYSTEM_HELP_LINE = {
  before: "Not sure where to start?",
  askPeppy: "Ask Pepita ↗",
};

export function getSystem(id: string | null | undefined): ShopSystem | undefined {
  return SHOP_SYSTEMS.find((s) => s.id === id);
}

export function productInSystem(
  p: Pick<Product, "id" | "category" | "variants">,
  system: ShopSystem
): boolean {
  return system.listed.includes(p.id) || (system.includes ? system.includes(p) : false);
}

/** Collection filter value for a system (shares the category filter state). */
export const SYSTEM_FILTER_PREFIX = "system:";
