import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const index = fs.readFileSync(path.join(__dirname, "Index.tsx"), "utf8");

describe("homepage CTAs are real crawlable links", () => {
  it("does not nest an <a> inside a wouter <Link>", () => {
    expect(index).not.toMatch(/<Link[^>]*>\s*<a\b/);
  });

  it("keeps Shop, Science, FAQ, and AI hrefs on the Link itself", () => {
    expect(index).toMatch(/<Link href="\/products" className="btn-primary">\s*Explore Products/);
    expect(index).toMatch(/<Link href="\/science" className="btn-secondary">\s*See the research/);
    expect(index).toMatch(/<Link href="\/faq" style=\{\{/);
    expect(index).toContain("See FAQ for full comparison →");
    // Dec 19, 2026 (Julia v3 brief): "View All Products" moved into the Guided shelf's
    // single action row, still a real link on the Link itself.
    const shelf = fs.readFileSync(path.resolve(__dirname, "../components/home/GuidedSystemShelf.tsx"), "utf8");
    expect(shelf).toMatch(/<Link href="\/products" className="btn-primary"[^>]*>\s*View All Products/);
    expect(index).toMatch(/<Link href="\/science" className="btn-secondary"/);
    expect(index).toContain("Explore the Research →");
    expect(index).toMatch(/<Link href="\/ai-assistant" className="btn-primary">/);
    expect(index).toContain("Talk to Pepita AI Concierge");
    expect(index).toMatch(/<Link href="\/products" className="btn-secondary">\s*Browse All Products/);
  });
});
