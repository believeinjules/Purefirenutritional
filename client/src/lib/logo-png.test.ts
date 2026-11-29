import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_LOGO } from "@/const";
import { DEFAULT_SHARE_IMAGE, organizationNode, SITE_URL } from "@/lib/seo";

const root = path.resolve(__dirname, "../../..");

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("retired /logo.png path", () => {
  it("does not use /logo.png in storefront, email, or prerender heads", () => {
    const files = [
      "client/index.html",
      "client/src/lib/seo/index.ts",
      "client/src/components/seo/SiteSeo.tsx",
      "client/src/components/Navigation.tsx",
      "api/_lib/email.ts",
    ];
    for (const rel of files) {
      expect(read(rel), rel).not.toContain("/logo.png");
    }
    // const.ts may mention the retired env value only to ignore it.
    expect(read("client/src/const.ts")).toContain('import.meta.env.VITE_APP_LOGO !== "/logo.png"');
    expect(read("client/src/const.ts")).toContain('"/logo-flame.jpeg"');
  });

  it("points Organization / share / app logo at the existing flame logo, and redirects the old URL", () => {
    expect(DEFAULT_SHARE_IMAGE).toBe("/logo-flame.jpeg");
    expect(organizationNode().logo).toBe(`${SITE_URL}${DEFAULT_SHARE_IMAGE}`);
    expect(APP_LOGO).toBe("/logo-flame.jpeg");
    expect(fs.existsSync(path.join(root, "client/public/logo-flame.jpeg"))).toBe(true);
    const vercel = JSON.parse(read("vercel.json"));
    expect(vercel.redirects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "/logo.png", destination: "/logo-flame.jpeg", statusCode: 301 }),
      ]),
    );
    const vite = read("vite.config.ts");
    expect(vite).toContain('pathname === "/logo.png"');
    expect(vite).toContain('"/logo-flame.jpeg"');
  });
});
