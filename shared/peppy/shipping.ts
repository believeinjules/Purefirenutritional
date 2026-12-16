/**
 * Store shipping questions ("How much does shipping cost to the UK?").
 *
 * Before this, such questions had no topic, product or health word, so the engine
 * marked them off-topic and answered "outside what I can help with". They are now
 * answered deterministically from shared/commerce-config.ts (the same numbers
 * checkout charges), never by the model, so the facts can't drift.
 */
import {
  ANIMAL_TISSUE_PRODUCT_IDS,
  COMMERCE_CONFIG,
  INTERNATIONAL_SHIPPING_CENTS,
  UK_MIN_PRODUCT_SUBTOTAL_CENTS,
} from "../commerce-config.js";
import { formatUSD } from "../format-price.js";
import type { PeppyProduct } from "./types.js";

const SHIPPING_WORDS =
  /\b(ship|ships|shipped|shipping|deliver|delivers|delivered|delivery|deliveries|postage)\b|\bfree shipping\b/i;

/** "Which countries do you ship to?", "do you ship internationally / overseas / abroad?" */
const WHERE_WORDS = /\b(countries|country|international|internationally|overseas|abroad|worldwide)\b/i;

export function isShippingQuestion(message: string): boolean {
  return SHIPPING_WORDS.test(message) || (WHERE_WORDS.test(message) && /\b(send|sends)\b/i.test(message));
}

const UK = /\b(u\.?\s?k\.?|united kingdom|britain|great britain|england|scotland|wales|northern ireland|london|british)\b/i;
const CANADA = /\b(canada|canadian)\b/i;
// No trailing \b after "U.S." (a period is not a word character).
const US_WORDS = /\b(?:u\.\s?s\.(?:a\.)?|usa\b|united states\b|america\b)/i;
/** Bare "US" only in capitals, so the pronoun "us" ("can you ship us…") is not read as the country. */
const US_CAPS = /\bUS\b/;
const US = { test: (m: string) => US_WORDS.test(m) || US_CAPS.test(m) };
/** Other destinations people may ask about. We ship to none of them. */
const OTHER_COUNTRY =
  /\b(australia|australian|new zealand|ireland|germany|france|italy|spain|portugal|netherlands|belgium|switzerland|austria|sweden|norway|denmark|finland|poland|mexico|brazil|argentina|chile|japan|china|india|singapore|korea|israel|turkey|greece|south africa|dubai|uae|united arab emirates|saudi arabia|europe|european union|asia|africa|south america|latin america)\b/i;

export type ShippingDestination = "uk" | "canada" | "us" | "other" | "general";

export function shippingDestination(message: string): ShippingDestination {
  if (CANADA.test(message)) return "canada";
  if (UK.test(message)) return "uk";
  if (OTHER_COUNTRY.test(message)) return "other";
  if (US.test(message)) return "us";
  return "general";
}

const US_RATE = formatUSD(COMMERCE_CONFIG.standardShippingUSD);
const FREE_AT = formatUSD(COMMERCE_CONFIG.freeShippingThresholdUSD);
const UK_RATE = formatUSD(INTERNATIONAL_SHIPPING_CENTS.GB / 100);
const UK_MIN = formatUSD(UK_MIN_PRODUCT_SUBTOTAL_CENTS / 100);

export const SHIPPING_US_SENTENCE = `U.S. shipping is ${US_RATE}, and it is free for domestic U.S. orders with a merchandise subtotal of ${FREE_AT} or more. Free shipping is domestic U.S. only.`;
export const SHIPPING_COUNTRIES_SENTENCE = "We ship only to the U.S. and the United Kingdom.";
export const SHIPPING_UK_SENTENCE = `UK shipping is ${UK_RATE} flat and never free, because free shipping is domestic U.S. only. UK orders need at least ${UK_MIN} in products (after any discount) and cannot include natural animal-tissue (Cytomax) products such as Zhenoluten. The buyer pays UK import VAT and any customs duties on delivery.`;
export const SHIPPING_CANADA_SENTENCE = "We don't ship to Canada.";
export const SHIPPING_POLICY_SENTENCE = "See our Shipping Policy for full details.";

export interface ShippingAnswer {
  summary: string;
  suggestions: string[];
}

/**
 * The shipping answer for a question. `mentioned` are catalog products named in
 * the question; an animal-tissue one asked about the UK gets a direct line.
 */
export function shippingAnswer(message: string, mentioned: readonly PeppyProduct[] = []): ShippingAnswer {
  const dest = shippingDestination(message);
  const restricted = mentioned.filter(p => (ANIMAL_TISSUE_PRODUCT_IDS as readonly string[]).includes(p.id));
  const restrictedLine =
    restricted.length > 0
      ? `${restricted.map(p => p.name).join(" and ")} ${
          restricted.length > 1 ? "are natural animal-tissue products, so they" : "is a natural animal-tissue product, so it"
        } cannot be shipped to the United Kingdom.`
      : "";
  const suggestions = ["Do you ship to the UK?", "Is shipping free?", "Which countries do you ship to?"];

  switch (dest) {
    case "canada":
      return {
        summary: `${SHIPPING_CANADA_SENTENCE} ${SHIPPING_COUNTRIES_SENTENCE} ${SHIPPING_US_SENTENCE} ${SHIPPING_POLICY_SENTENCE}`,
        suggestions,
      };
    case "uk":
      return {
        summary:
          restricted.length > 0
            ? `${restrictedLine.trim()} ${SHIPPING_UK_SENTENCE} ${SHIPPING_POLICY_SENTENCE}`
            : `Yes, we ship to the United Kingdom. ${SHIPPING_UK_SENTENCE} ${SHIPPING_POLICY_SENTENCE}`,
        suggestions,
      };
    case "other":
      return {
        summary: `No, we don't ship to that destination. ${SHIPPING_COUNTRIES_SENTENCE} ${SHIPPING_US_SENTENCE} ${SHIPPING_UK_SENTENCE} ${SHIPPING_POLICY_SENTENCE}`,
        suggestions,
      };
    case "us":
      return {
        summary: `${SHIPPING_US_SENTENCE} ${SHIPPING_COUNTRIES_SENTENCE} ${SHIPPING_POLICY_SENTENCE}`,
        suggestions,
      };
    default:
      return {
        summary: `${SHIPPING_US_SENTENCE} ${SHIPPING_COUNTRIES_SENTENCE} ${SHIPPING_UK_SENTENCE}${
          restrictedLine ? " " + restrictedLine : ""
        } ${SHIPPING_POLICY_SENTENCE}`,
        suggestions,
      };
  }
}
