import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../..");
const html = fs.readFileSync(path.join(root, "client/index.html"), "utf8");

describe("deferred Google Analytics (G-668NBS8W48)", () => {
  it("keeps the existing measurement ID and queues gtag/pageview before the library loads", () => {
    expect(html).toContain("G-668NBS8W48");
    expect(html).toContain("window.dataLayer = window.dataLayer || []");
    expect(html).toContain("function gtag(){dataLayer.push(arguments);}");
    expect(html).toContain("gtag('js', new Date())");
    expect(html).toContain("gtag('config', 'G-668NBS8W48')");
    // Only this one property ID appears.
    expect(html.match(/G-[A-Z0-9]+/g)).toEqual(["G-668NBS8W48", "G-668NBS8W48"]);
  });

  it("does not fetch gtag.js until load/idle or the first interaction", () => {
    expect(html).not.toMatch(/<script\s+async\s+src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-668NBS8W48"/);
    expect(html).toContain("https://www.googletagmanager.com/gtag/js?id=G-668NBS8W48");
    expect(html).toContain("requestIdleCallback");
    expect(html).toContain("addEventListener('load'");
    expect(html).toContain("pointerdown");
    expect(html).toContain("if (loaded) return");
  });
});
