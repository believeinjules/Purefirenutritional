import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { JOURNAL_ARTICLES } from "@/content/learnArticles";
import { responsiveImage } from "@/lib/responsiveImage";

const journal = fs.readFileSync(path.join(__dirname, "Journal.tsx"), "utf8");
const root = path.resolve(__dirname, "../../..");

describe("/learn listing covers (item 10)", () => {
  it("uses responsive webp variants with reserved dimensions, and not a mount-time ::after overlay", () => {
    expect(journal).toContain("responsiveImage(a.cover.jpg");
    expect(journal).toContain("width={1280}");
    expect(journal).toContain("height={720}");
    expect(journal).toContain('className="block w-full aspect-video object-cover max-md:aspect-square"');
    expect(journal).toContain('className="absolute inset-0 md:hidden"');
    expect(journal).not.toMatch(/max-md:after:absolute/);
    expect(journal).not.toMatch(/<picture>/);
  });

  it("has 240/480/960 webp variants in the manifest and on disk for every article cover", () => {
    const covers = JOURNAL_ARTICLES.map((a) => a.cover?.jpg).filter(Boolean) as string[];
    expect(covers.length).toBeGreaterThan(0);
    for (const jpg of covers) {
      const attrs = responsiveImage(jpg, "100vw", 960);
      expect(attrs.src, jpg).toMatch(/\/opt\/images\/learn\/.+-960\.webp$/);
      expect(attrs.srcSet, jpg).toContain("240w");
      expect(attrs.srcSet, jpg).toContain("480w");
      expect(attrs.srcSet, jpg).toContain("960w");
      for (const w of [240, 480, 960]) {
        const file = path.join(root, "client/public", `opt${jpg.replace(/\.[^.]+$/, "")}-${w}.webp`);
        expect(fs.existsSync(file), file).toBe(true);
      }
    }
  });
});
