import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { COMMERCE_CONFIG, INTERNATIONAL_SHIPPING_CENTS, SHIP_TO_COUNTRY_CODES } from "@shared/commerce-config";
import {
  CONTACT_EMAIL,
  SUPPORT_EMAIL,
  FDA_DISCLAIMER,
  POLICIES,
  POLICY_LAST_UPDATED,
  POLICY_LIST,
  SHIP_TO_COUNTRIES,
  type Policy,
} from "@/content/policies";
import { PUBLIC_STATIC_ROUTES } from "@/lib/seo/sitemap";
import { routeHead } from "@/lib/seo";

const root = path.resolve(__dirname, "../../../..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

/** Every piece of visible text on a policy page. */
function allText(p: Policy): string {
  const blocks = p.sections.flatMap((s) => [
    s.heading,
    ...s.body.map((b) => (typeof b === "string" ? b : "list" in b ? b.list.join("\n") : b.callout)),
  ]);
  return [p.title, p.description, p.intro, ...(p.summary ?? []), ...blocks].join("\n");
}

describe("policy pages: routing and SEO", () => {
  const app = read("client/src/App.tsx");

  it.each(POLICY_LIST.map((p) => [p.path, p] as const))("%s is a routed, indexable page in the sitemap", (route, p) => {
    expect(app).toContain(`<Route path="${route}"`);
    expect(PUBLIC_STATIC_ROUTES).toContain(route);
    expect(routeHead(route)?.noindex).toBeFalsy();
    expect(p.metaTitle).toMatch(/\| Pure Fire Nutritional$/);
    expect(p.description.length).toBeGreaterThan(50);
    expect(p.description.length).toBeLessThanOrEqual(160);
  });

  it("each page has its own title and description", () => {
    expect(new Set(POLICY_LIST.map((p) => p.metaTitle)).size).toBe(4);
    expect(new Set(POLICY_LIST.map((p) => p.description)).size).toBe(4);
  });

  it("the footer links all four pages", () => {
    const footer = read("client/src/components/Footer.tsx");
    for (const p of POLICY_LIST) expect(footer).toContain(`href="${p.path}"`);
  });

  it("/learn is a 301 to the /journal index (vercel.json) and redirects in-app too", () => {
    const vercel = JSON.parse(read("vercel.json"));
    expect(vercel.redirects).toContainEqual({ source: "/journal", destination: "/learn", statusCode: 301 });
    expect(app).toMatch(/<Route path="\/journal">\s*<Redirect to="\/learn" replace \/>/);
  });
});

describe("policy pages: content", () => {
  it.each(POLICY_LIST.map((p) => [p.path, p] as const))("%s: complete copy, no placeholders", (_r, p) => {
    const t = allText(p);
    expect(POLICY_LAST_UPDATED).toBe("December 14, 2026");
    expect(t).not.toMatch(/\bTBD\b|\bTODO\b|lorem|ipsum|placeholder|\bXXX\b|\[insert|\{\{/i);
    expect(t).toContain(p.contactEmail);
    expect(p.sections.length).toBeGreaterThanOrEqual(5);
  });

  it.each(POLICY_LIST.map((p) => [p.path, p] as const))("%s: no phone number or street address", (_r, p) => {
    const t = allText(p);
    expect(t).not.toMatch(/\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/);
    expect(t).not.toMatch(/\b\d{2,5}\s+\w+(\s\w+)?\s(Ave|Avenue|St|Street|Rd|Road|Blvd|Suite)\b/i);
  });

  it.each(POLICY_LIST.map((p) => [p.path, p] as const))("%s: makes no health claims", (_r, p) => {
    // The FDA disclaimer itself says "diagnose, treat, cure, or prevent", so it is excluded.
    const t = allText(p).split(FDA_DISCLAIMER).join(" ");
    expect(t).not.toMatch(/\b(cures?|heals?|prevents? (disease|illness)|boosts?|anti-aging|lifespan|longevity|clinically proven|guaranteed results?)\b/i);
    expect(t).not.toMatch(/\b(treats?|treatment for|relie(f|ves?)|supports?|improves?|reduces?) (your |a |any )?(condition|disease|illness|symptoms?|health|immunity|energy|sleep|aging)\b/i);
  });

  it("order policies point to support@, legal policies to contact@", () => {
    expect(POLICIES.shipping.contactEmail).toBe(SUPPORT_EMAIL);
    expect(POLICIES.returns.contactEmail).toBe(SUPPORT_EMAIL);
    expect(POLICIES.privacy.contactEmail).toBe(CONTACT_EMAIL);
    expect(POLICIES.terms.contactEmail).toBe(CONTACT_EMAIL);
    expect(allText(POLICIES.shipping)).not.toContain(CONTACT_EMAIL);
    expect(allText(POLICIES.returns)).not.toContain(CONTACT_EMAIL);
    for (const p of POLICY_LIST) expect(allText(p)).not.toMatch(/info@|purefiren@gmail\.com|julia@/);
  });

  it("terms carry the FDA dietary-supplement disclaimer", () => {
    expect(FDA_DISCLAIMER).toBe(
      "These statements have not been evaluated by the Food and Drug Administration. These products are not intended to diagnose, treat, cure, or prevent any disease."
    );
    expect(allText(POLICIES.terms)).toContain(FDA_DISCLAIMER);
  });

  it("shipping numbers come from the store config", () => {
    const t = allText(POLICIES.shipping);
    expect(t).toContain(`$${COMMERCE_CONFIG.standardShippingUSD.toFixed(2)}`);
    expect(t).toContain(`$${COMMERCE_CONFIG.freeShippingThresholdUSD} or more`);
  });

  it("ship-to countries are the U.S., Canada and the U.K., the same list checkout sends Stripe", () => {
    expect(SHIP_TO_COUNTRIES.map((c) => c.code)).toEqual(["US", "CA", "GB"]);
    expect(SHIP_TO_COUNTRIES.map((c) => c.code)).toEqual([...SHIP_TO_COUNTRY_CODES]);
    // Stripe's allowed_countries is the one country the shopper chose, which the server has
    // already validated against SHIP_TO_COUNTRY_CODES; it is never a hard-coded list.
    const checkout = read("api/_lib/checkout-session.ts");
    expect(checkout).toMatch(/allowed_countries:\s*\[shipCountry\]/);
    expect(checkout).not.toMatch(/"(AU|NZ|IE)"/);
    const t = allText(POLICIES.shipping);
    expect(t).toContain("Checkout currently accepts shipping addresses in the United States, Canada and the United Kingdom.");
    expect(t).not.toMatch(/Australia|New Zealand|Ireland/);
  });

  it("shipping page states the flat Canada and U.K. rates and keeps the U.S. rule U.S.-only", () => {
    const t = allText(POLICIES.shipping);
    expect(t).toContain("U.S. shipping is $11.98, and it is free when the merchandise subtotal is $155 or more.");
    expect(t).toContain(
      `Shipping to Canada is $${INTERNATIONAL_SHIPPING_CENTS.CA / 100} and to the United Kingdom is $${INTERNATIONAL_SHIPPING_CENTS.GB / 100}`
    );
    expect(t).toContain("free shipping does not apply to them");
    expect(t).not.toContain("The same shipping charge applies to every country");
    // Duties stay the buyer's responsibility.
    expect(t).toContain("Customs duties, import taxes and brokerage fees are not included in our prices or shipping charge. They are the recipient's responsibility.");
  });

  it("returns policy matches the FAQ: unopened products within 30 days", () => {
    const faq = read("client/src/pages/FAQ.tsx");
    expect(faq).toContain("return unopened products within 30 days");
    expect(allText(POLICIES.returns)).toContain("unopened products in their original, sealed packaging within 30 days of delivery");
  });
});
