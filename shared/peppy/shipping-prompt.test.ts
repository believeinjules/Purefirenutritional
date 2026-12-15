import { describe, expect, it } from "vitest";
import { PEPPY_SYSTEM_PROMPT } from "./prompt";

describe("Pepita shipping facts", () => {
  it("states free shipping is domestic U.S. only, ships to the U.S. and U.K. only, and the U.K. rules", () => {
    expect(PEPPY_SYSTEM_PROMPT).toContain("free on U.S. orders of $155 or more. Free shipping is domestic U.S. only");
    expect(PEPPY_SYSTEM_PROMPT).toContain("We ship only to the U.S. and the United Kingdom. UK shipping is $34 flat and never free.");
    expect(PEPPY_SYSTEM_PROMPT).toContain("UK orders need at least $190 in products");
    expect(PEPPY_SYSTEM_PROMPT).not.toMatch(/Canada/);
  });
});
