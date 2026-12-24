import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PEPPY_SYSTEM_PROMPT } from "./prompt";

const read = (rel: string) => fs.readFileSync(path.join(__dirname, rel), "utf8");

describe("Pepita customer wording (Julia, 2026-12-24)", () => {
  it("product card fallback points to the label without internal verification status", () => {
    const card = read("../../client/src/components/peppy/PepitaProductCard.tsx");
    expect(card).toContain('directions ?? "See the product label for directions."');
    expect(card).not.toMatch(/Not verified yet/);
  });

  it("prompt tells Pepita not to expose verification status or repeat the disclaimers", () => {
    expect(PEPPY_SYSTEM_PROMPT).toContain('simply say "Follow the directions on the product label"');
    expect(PEPPY_SYSTEM_PROMPT).toMatch(/Never tell the customer that directions or any other detail are "not verified"/);
    expect(PEPPY_SYSTEM_PROMPT).not.toMatch(/haven't been verified yet|isn't verified yet/);
    expect(PEPPY_SYSTEM_PROMPT).toMatch(/don't repeat the FDA disclaimer, "not medical advice"/);
    expect(PEPPY_SYSTEM_PROMPT).not.toContain("prefer wording like \"This supplement hasn't been evaluated by the FDA");
    // Guardrails stay: no invented dosing, no disease claims, doctor-only rules.
    expect(PEPPY_SYSTEM_PROMPT).toContain("Never invent or transfer dosing.");
    expect(PEPPY_SYSTEM_PROMPT).toMatch(/Never say a supplement or peptide treats, cures, prevents, reverses or mitigates a disease/);
    expect(PEPPY_SYSTEM_PROMPT).toContain("Educational information, not medical advice. Not intended to diagnose, treat, cure, or prevent any disease.");
  });
});
