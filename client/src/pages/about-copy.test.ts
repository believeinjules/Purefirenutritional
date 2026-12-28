import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const about = fs.readFileSync(path.join(__dirname, "About.tsx"), "utf8");
const index = fs.readFileSync(path.join(__dirname, "Index.tsx"), "utf8");

describe("About copy (Julia, item 8 lines 8–13 only)", () => {
  it("rewrites the six approved lines and leaves the rest of /about and the homepage untouched", () => {
    expect(about).toContain(
      "Industry veteran with more than 20 years of experience in the fitness, nutrition, and business industries, bringing a unique blend of business acumen and wellness knowledge.",
    );
    expect(about).not.toContain("over 20 years of combined experience");

    expect(about).toContain(
      "We saw the same struggle from two different angles: people were working on either the body or the mind, but rarely both.",
    );
    expect(about).not.toContain("engine with no driver");

    const explain =
      "We explain our products using published peer-reviewed research.";
    expect(about).toContain(
      "We never compromise on scientific accuracy. " + explain,
    );
    expect(about.split(explain).length - 1).toBe(1);
    const sciBlock = about.slice(
      about.indexOf("Scientific Integrity"),
      about.indexOf("Quality Excellence"),
    );
    expect(sciBlock).not.toMatch(/CardDescription/);
    expect(about).not.toContain("Every product is backed by rigorous research and clinical evidence");
    expect(about).not.toContain("Our formulations are based on");
    expect(about).not.toContain("proven clinical outcomes");

    expect(about).toContain("Look up your bottle's lot number and expiry date in");
    expect(about).toContain('href="/batch-passport"');
    expect(about).toContain("We choose our products carefully and source them directly from the manufacturer.");
    expect(about).not.toContain("Lot number, expiry, and certificate of analysis listed on every product");
    expect(about).not.toContain("state-of-the-art manufacturing");

    // Explicitly left unchanged
    expect(about).toContain("For a combined two decades");
    expect(about).toContain("fitness empires");
    expect(about).toContain("therapist and wellness coach");
    expect(about).toContain("Masters degrees in both Psychology and Mental Health Counseling");
    expect(about).toContain("National Guild of Hypnotists");
    expect(about).toContain("A therapist of 20 years");

    // Homepage copy must stay exactly
    expect(index).toContain(
      "Our product selection is informed by decades of peptide bioregulation research, published scientific literature, and manufacturer documentation.",
    );
    expect(index).toContain(
      "Lot number, expiry, and certificate of analysis listed on every product where available.",
    );
  });
});
