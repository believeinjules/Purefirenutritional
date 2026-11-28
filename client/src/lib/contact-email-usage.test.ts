import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

/** General storefront pages should show contact@, not support@. */
const GENERAL = [
  "pages/Checkout.tsx",
  "pages/CheckoutSuccess.tsx",
  "pages/Contact.tsx",
  "pages/review/WriteReview.tsx",
  "components/Footer.tsx",
  "pages/About.tsx",
];

/** Help / order-support pages keep support@. */
const HELP = [
  "pages/FAQ.tsx",
  "content/policies.ts",
  "pages/Dashboard.tsx",
  "pages/AuthorizedRetailer.tsx",
  "content/spotAFake.ts",
];

describe("contact@ vs support@ (Julia, 2026-11-28)", () => {
  it("general pages (checkout, footer, /contact, review form, about) use CONTACT_EMAIL", () => {
    for (const f of GENERAL) {
      const src = read(f);
      expect(src, f).toContain("CONTACT_EMAIL");
      expect(src, f).not.toContain("SUPPORT_EMAIL");
    }
    expect(read("lib/seo/publicHeads.ts")).toContain("contact@purefirenutritional.com");
    expect(read("lib/seo/publicHeads.ts")).not.toMatch(/\/contact[\s\S]*support@purefirenutritional\.com/);
  });

  it("help pages (FAQ, shipping/returns, dashboard order help, authenticity, spot-a-fake) keep SUPPORT_EMAIL", () => {
    for (const f of HELP) {
      expect(read(f), f).toContain("SUPPORT_EMAIL");
    }
  });
});
