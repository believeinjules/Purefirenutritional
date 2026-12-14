import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { products } from "@/data/products";
import { getUnitPriceUSD } from "@shared/product-prices";
import { COMMERCE_CONFIG } from "@shared/commerce-config";
import {
  absoluteUrl,
  canonicalUrl,
  hasClaimLanguage,
  offerShippingDetails,
  PRIVATE_ROUTES,
  productHead,
  productTitle,
  productSnippet,
  productJsonLd,
  productBrand,
  returnPolicyJsonLd,
  productMetaDescription,
  routeHead,
  splitSentences,
} from "./index";
import { SPOT_A_FAKE } from "@/content/spotAFake";
import { LEARN_ARTICLES } from "@/content/learnArticles";
import { buildSitemapXml, PUBLIC_STATIC_ROUTES, UNLISTED_ROUTES } from "./sitemap";
import { JOURNAL_TITLE, JOURNAL_DESCRIPTION } from "./publicHeads";

const root = path.resolve(__dirname, "../../../..");

describe("product meta descriptions", () => {
  it.each(products.map((p) => [p.id, p] as const))("%s: short, non-empty, no claim wording", (_id, p) => {
    const d = productMetaDescription(p);
    expect(d.length).toBeGreaterThan(30);
    expect(d.length).toBeLessThanOrEqual(160);
    expect(hasClaimLanguage(d)).toBe(false);
  });

  it("drops disease / clinical sentences and keeps the safe lead sentence", () => {
    const d = productMetaDescription({
      name: "Testex",
      description:
        "Testex is a heart peptide bioregulator. Clinically studied for heart disease. Available in 20-capsule and 60-capsule formats.",
    });
    expect(d).toBe("Testex is a heart peptide bioregulator.");
  });

  it("does not split sentences on St. / Prof.", () => {
    expect(splitSentences("Developed by Prof. Khavinson in St. Petersburg. Second.")).toEqual([
      "Developed by Prof. Khavinson in St. Petersburg.",
      "Second.",
    ]);
  });
});

describe("product structured data", () => {
  it.each(products.map((p) => [p.id, p] as const))("%s: prices match checkout pricing", (_id, p) => {
    const ld = JSON.parse(JSON.stringify(productJsonLd(p))) as any;
    const url = `https://www.purefirenutritional.com/products/${p.id}`;
    expect(ld.url).toBe(url);
    expect(ld.image[0]).toMatch(/^https:\/\/www\.purefirenutritional\.com\//);
    expect(ld.description).toBe(productSnippet(p));
    expect(JSON.stringify(ld)).not.toMatch(/AggregateOffer/);

    const sized = (p.variants ?? []).length > 1;
    const checkOffer = (o: any, sku: string, price: number) => {
      expect(o["@type"]).toBe("Offer");
      expect(o.url).toBe(url);
      expect(o.sku).toBe(sku);
      expect(o.priceCurrency).toBe("USD");
      expect(o.price).toBe(price.toFixed(2));
      expect(o.itemCondition).toBe("https://schema.org/NewCondition");
      expect(o.seller.name).toBe("Pure Fire Nutritional");
      expect(o.shippingDetails[0].shippingRate.value).toBe(
        price >= COMMERCE_CONFIG.freeShippingThresholdUSD ? "0.00" : COMMERCE_CONFIG.standardShippingUSD.toFixed(2)
      );
    };
    if (sized) {
      expect(ld["@type"]).toBe("ProductGroup");
      expect(ld.productGroupID).toBe(p.id);
      expect(ld.variesBy).toEqual(["https://schema.org/size"]);
      expect(ld.offers).toBeUndefined();
      expect(ld.hasVariant.map((v: any) => v.size)).toEqual(["20 Capsules", "60 Capsules"]);
      expect(ld.hasVariant.map((v: any) => v.name)).toEqual([`${p.name} 20 Capsules`, `${p.name} 60 Capsules`]);
      checkOffer(ld.hasVariant[0].offers, ld.hasVariant[0].sku, getUnitPriceUSD(p, "20"));
      checkOffer(ld.hasVariant[1].offers, ld.hasVariant[1].sku, getUnitPriceUSD(p, "60"));
      expect(ld.hasVariant[0].sku).toMatch(new RegExp(`^${p.id}-`));
    } else {
      expect(ld["@type"]).toBe("Product");
      expect(ld.sku).toBe(p.id);
      checkOffer(ld.offers, p.id, getUnitPriceUSD(p));
      expect(ld.offers.availability).toBe(
        p.fulfillment === "in_stock" ? "https://schema.org/InStock" : "https://schema.org/BackOrder"
      );
    }
  });

  it("brand is the manufacturer from the collection tags, seller is Pure Fire; unknown brands omitted", () => {
    const brand = (id: string) => (productJsonLd(products.find((p) => p.id === id)!) as any).brand?.name;
    expect(brand("bonomarlot")).toBe("Khavinson Cytomax");
    expect(brand("pinealon")).toBe("Khavinson Cytogen");
    expect(brand("revilab-ml-02")).toBe("Revilab");
    expect(productBrand("zinsil-t")).toBeUndefined();
    expect(brand("zinsil-t")).toBeUndefined();
    for (const p of products) expect(productBrand(p.id)).not.toBe("Pure Fire Nutritional");
  });

  it("offer shipping details: U.S. rule as before, Canada $28 and U.K. $34 never free", () => {
    for (const price of [72, 180, 500]) {
      const details = offerShippingDetails(price, true) as any[];
      const byCountry = Object.fromEntries(
        details.map((d) => [d.shippingDestination.map((r: any) => r.addressCountry).join(","), d])
      );
      expect(Object.keys(byCountry)).toEqual(["US", "CA", "GB"]);
      expect(byCountry.US.shippingRate.value).toBe(price >= COMMERCE_CONFIG.freeShippingThresholdUSD ? "0.00" : "11.98");
      expect(byCountry.CA.shippingRate.value).toBe("28.00");
      expect(byCountry.GB.shippingRate.value).toBe("34.00");
      for (const c of ["CA", "GB"]) expect(byCountry[c].deliveryTime.transitTime).toMatchObject({ minValue: 7, maxValue: 21 });
      expect(byCountry.US.deliveryTime.transitTime).toMatchObject({ minValue: 3, maxValue: 7 });
    }
    expect(JSON.stringify(offerShippingDetails(72, true))).not.toMatch(/"AU"|"NZ"|"IE"/);
  });

  it("returns page carries the organization return policy from the Returns page", () => {
    const ld = returnPolicyJsonLd() as any;
    const pol = ld.hasMerchantReturnPolicy;
    expect(pol.merchantReturnDays).toBe(30);
    expect(pol.applicableCountry).toEqual(["US", "CA", "GB"]);
    expect(pol.returnPolicyCategory).toBe("https://schema.org/MerchantReturnFiniteReturnWindow");
    expect(pol.merchantReturnLink).toBe("https://www.purefirenutritional.com/returns");
  });

  it("in-stock products are InStock, explicit 2-week products BackOrder, out of stock wins", () => {
    const base = { name: "X", priceUSD: 10 };
    expect((productJsonLd({ ...base, id: "sigumir" }) as any).offers.availability).toBe("https://schema.org/InStock");
    expect((productJsonLd({ ...base, id: "x" }) as any).offers.availability).toBe("https://schema.org/InStock");
    expect((productJsonLd({ ...base, id: "x", fulfillment: "ships_2_weeks" }) as any).offers.availability).toBe("https://schema.org/BackOrder");
    expect((productJsonLd({ ...base, id: "sigumir", in_stock: false }) as any).offers.availability).toBe("https://schema.org/OutOfStock");
  });

  it("marks out-of-stock variants", () => {
    const ld = productJsonLd({
      id: "x",
      name: "X",
      priceUSD: 10,
      variants: [
        { id: "20-count", name: "20 Capsules", priceUSD: 10, inStock: false },
        { id: "60-count", name: "60 Capsules", priceUSD: 25, inStock: false },
      ],
    }) as any;
    expect(ld.hasVariant.map((v: any) => v.offers.availability)).toEqual([
      "https://schema.org/OutOfStock",
      "https://schema.org/OutOfStock",
    ]);
  });

  it("product head uses the canonical /products/<id> path", () => {
    const legacyProduct = products.find((p) => p.id === "revilab-sl-02")!; // not rolled out
    const head = productHead(legacyProduct);
    expect(head.path).toBe(`/products/${legacyProduct.id}`);
    expect(head.title).toBe(productTitle(legacyProduct));
    expect(head.title.startsWith(legacyProduct.name)).toBe(true);
    expect(head.title).toMatch(/Pure Fire/);
    expect(head.title).toMatch(/ \| Pure Fire Nutritional$/);
  });
});

describe("urls", () => {
  it("canonical URLs are on www with no trailing slash or query", () => {
    expect(canonicalUrl("/")).toBe("https://www.purefirenutritional.com/");
    expect(canonicalUrl("/products/")).toBe("https://www.purefirenutritional.com/products");
    expect(canonicalUrl("/products?category=X")).toBe("https://www.purefirenutritional.com/products");
  });

  it("absolute image URLs are encoded once", () => {
    expect(absoluteUrl("/products/a b.png")).toBe("https://www.purefirenutritional.com/products/a%20b.png");
    expect(absoluteUrl("/products/a%20b.png")).toBe("https://www.purefirenutritional.com/products/a%20b.png");
    expect(absoluteUrl("https://cdn.example.com/x.png")).toBe("https://cdn.example.com/x.png");
  });
});

import { CATEGORY_ROUTES } from "@/data/bodySystems";

describe("routes, robots and sitemap", () => {
  const app = fs.readFileSync(path.join(root, "client/src/App.tsx"), "utf8");
  const appRoutes = new Set(Array.from(app.matchAll(/<Route path="([^"]+)"/g), (m) => m[1]));

  it("every sitemap / unlisted / private route is a real route in App.tsx", () => {
    for (const r of [...PUBLIC_STATIC_ROUTES, ...UNLISTED_ROUTES, ...Object.keys(PRIVATE_ROUTES)]) {
      expect(appRoutes.has(r), r).toBe(true);
    }
  });

  it("every route in App.tsx is served by the build (prerendered or redirected), so no real page 404s", () => {
    // There is no catch-all rewrite: a URL with no prerendered file gets dist/404.html with HTTP 404.
    const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
    const redirected = new Set<string>(vercel.redirects.map((r: { source: string }) => r.source));
    // Dynamic routes prerendered from data in prerender.mjs (catalog products, published certificates).
    // /review/:slug: one noindex shell per catalog product. /__dev/*: DEV-only routes.
    // /products/{system,collection,goal}/:slug: one page per browse page (CATEGORY_ROUTES).
    // /batch-passport/:key: one noindex page per batch (BATCH_ROUTES, shared/batches.ts).
    const prerenderedFromData = new Set(["/products/:id", "/authenticity/:slug", "/review/:slug", "/products/system/:slug", "/products/collection/:slug", "/products/goal/:slug", "/batch-passport/:key"]);
    // /bundles/:slug: one prerendered page per LIVE bundle (liveBundleRoutes in prerender.mjs);
    // draft bundles intentionally have no file (404) and render only in preview builds.
    prerenderedFromData.add("/bundles/:slug");
    const prerendered = new Set([...PUBLIC_STATIC_ROUTES, ...UNLISTED_ROUTES, ...Object.keys(PRIVATE_ROUTES), ...CATEGORY_ROUTES]);
    const unserved = Array.from(appRoutes).filter(
      (r) => r !== "/404" && !r.startsWith("/__dev/") && !prerendered.has(r) && !prerenderedFromData.has(r) && !redirected.has(r)
    );
    expect(unserved).toEqual([]);
  });

  it("admin pages are private (noindex, not in the sitemap)", () => {
    const adminRoutes = Array.from(appRoutes).filter((r) => r === "/admin" || r.startsWith("/admin/"));
    expect(adminRoutes).toEqual(expect.arrayContaining(["/admin", "/admin/products", "/admin/reviews"]));
    for (const r of adminRoutes) {
      expect(PRIVATE_ROUTES[r]?.noindex, r).toBe(true);
      expect(PUBLIC_STATIC_ROUTES).not.toContain(r);
    }
  });

  it("/how-to-spot-a-fake is a real page, but unlisted and noindex while it is a draft", () => {
    if (SPOT_A_FAKE.published) {
      expect(PUBLIC_STATIC_ROUTES).toContain("/how-to-spot-a-fake");
      expect(UNLISTED_ROUTES).not.toContain("/how-to-spot-a-fake");
    } else {
      expect(UNLISTED_ROUTES).toContain("/how-to-spot-a-fake");
      expect(PUBLIC_STATIC_ROUTES).not.toContain("/how-to-spot-a-fake");
      expect(routeHead("/how-to-spot-a-fake")).toBeUndefined(); // the page sets its own title + noindex
    }
  });

  it("Peptalk stays public and indexable", () => {
    expect(PUBLIC_STATIC_ROUTES).toContain("/peptalk");
    expect(routeHead("/peptalk")?.noindex).toBeFalsy();
  });

  it("private routes are noindex and never in the sitemap", () => {
    for (const [r, head] of Object.entries(PRIVATE_ROUTES)) {
      expect(head.noindex).toBe(true);
      expect(PUBLIC_STATIC_ROUTES).not.toContain(r);
    }
  });

  it("robots.txt disallows private paths and points to the sitemap", () => {
    const robots = fs.readFileSync(path.join(root, "client/public/robots.txt"), "utf8");
    for (const p of ["/admin", "/api/", "/cart", "/checkout", "/wishlist", "/dashboard", "/orders", "/auth/"]) {
      expect(robots).toContain(`Disallow: ${p}\n`);
    }
    expect(robots).not.toMatch(/Disallow: \/products/);
    expect(robots).not.toMatch(/Disallow: \/peptalk/);
    expect(robots).toContain("Sitemap: https://www.purefirenutritional.com/sitemap.xml");
  });

  it("sitemap XML dedupes and escapes", () => {
    const xml = buildSitemapXml([
      { path: "/", lastmod: "2026-10-06" },
      { path: "/products/a&b" },
      { path: "/products/a&b/" },
    ]);
    expect(xml.match(/<loc>/g)).toHaveLength(2);
    expect(xml).toContain("<loc>https://www.purefirenutritional.com/products/a&amp;b</loc>");
    expect(xml).toContain("<lastmod>2026-10-06</lastmod>");
  });
});

describe("vercel.json redirects", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));

  it("old -n20 / -n60 slugs redirect (301) for exactly the products sold in 20/60 sizes", () => {
    const rule = vercel.redirects.find((r: any) => r.source.includes(":size(n20|n60)"));
    expect(rule.statusCode).toBe(301);
    expect(rule.destination).toBe("/products/:id");
    const ids = rule.source.match(/:id\(([^)]+)\)/)[1].split("|").sort();
    const sized = products
      .filter((p) => (p.variants ?? []).some((v) => v.id === "60-count"))
      .map((p) => p.id)
      .sort();
    expect(ids).toEqual(sized);
  });

  it("/product/:id is a 301 to /products/:id and there is no catch-all rewrite", () => {
    expect(vercel.redirects).toContainEqual({
      source: "/product/:id",
      destination: "/products/:id",
      statusCode: 301,
    });
    // Exact API rewrite only — no SPA catch-all, so unknown URLs still 404.
    const rewrites = vercel.rewrites ?? [];
    expect(rewrites).toEqual([
      { source: "/api/orders", destination: "/api/stripe/session/my-orders" },
    ]);
    expect(rewrites.some((r: { source: string }) => r.source === "/:path*" || r.source === "/(.*)")).toBe(false);
  });
});

describe("/learn index", () => {
  const app = fs.readFileSync(path.join(root, "client/src/App.tsx"), "utf8");
  const page = fs.readFileSync(path.join(root, "client/src/pages/Journal.tsx"), "utf8");
  const nav = fs.readFileSync(path.join(root, "client/src/components/Navigation.tsx"), "utf8");

  it("is a real, prerendered, sitemap-listed public route", () => {
    expect(app).toContain('<Route path="/learn" component={Journal} />');
    expect(PUBLIC_STATIC_ROUTES).toContain("/learn");
    expect(UNLISTED_ROUTES).not.toContain("/learn");
    expect(PRIVATE_ROUTES["/learn"]).toBeUndefined();
    expect(buildSitemapXml(PUBLIC_STATIC_ROUTES.map((p) => ({ path: p })))).toContain(`<loc>${canonicalUrl("/learn")}</loc>`);
  });

  it("sets its own title, meta description and canonical", () => {
    expect(page).toMatch(/<PageSeo title=\{JOURNAL_TITLE\} description=\{JOURNAL_DESCRIPTION\} path="\/learn" \/>/);
    expect(page).toContain('text="Longevity Journal" />');
    expect(JOURNAL_TITLE).toBe("Longevity Journal | Pure Fire Nutritional");
    expect(JOURNAL_DESCRIPTION).toContain("Longevity Journal");
    expect(JOURNAL_DESCRIPTION.length).toBeLessThanOrEqual(160);
    expect(canonicalUrl("/learn")).toBe("https://www.purefirenutritional.com/learn");
  });

  it("every listed article is a real, sitemap-listed /learn/... page with a description", () => {
    expect(LEARN_ARTICLES).toHaveLength(12);
    for (const a of LEARN_ARTICLES) {
      expect(a.href.startsWith("/learn/"), a.href).toBe(true);
      expect(app).toContain(`<Route path="${a.href}"`);
      expect(PUBLIC_STATIC_ROUTES).toContain(a.href);
      expect(a.description.length, a.href).toBeGreaterThan(20);
      expect(a.description.length, a.href).toBeLessThanOrEqual(160);
      if (a.cover) expect(fs.existsSync(path.join(root, "client/public", a.cover.jpg)), a.cover.jpg).toBe(true);
    }
  });

  it("the Science nav submenu lists 2 articles in order, then Longevity Journal (no TSP link)", () => {
    const labels = LEARN_ARTICLES.filter((a) => !a.hideFromNav).map((a) => a.navLabel ?? a.title);
    expect(labels).toEqual([
      "What Are Khavinson Peptide Bioregulators?",
      "Buying Khavinson Peptides in the U.S.",
    ]);
    // Peptides in Context is on /journal only, at its unchanged URL.
    const pic = LEARN_ARTICLES.find((a) => a.href === "/learn/peptides-in-context-systems-view");
    expect(pic?.hideFromNav).toBe(true);
    // The on-page title of the US article stays the full title.
    expect(LEARN_ARTICLES.find((a) => a.href === "/learn/buy-khavinson-peptides-usa")?.title).toBe("Where to Buy Authentic Khavinson Peptides in the USA: A Complete Guide");
    expect(nav).toContain("LEARN_ARTICLES.filter((a) => !a.hideFromNav).map((a) => ({ label: a.navLabel ?? a.title, href: a.href }))");
    expect(nav).toContain('{ label: "Longevity Journal", href: "/learn" }');
    expect(nav).toMatch(/href === "\/science"/); // "Science" itself still links to /science
    expect(nav).not.toMatch(/short ?peptide|theshortpeptide/i);
    expect(nav).not.toMatch(/blog|\/articles/i);
  });

  it("/journal 301s to /learn and there is no /blog or /articles route", () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
    expect(vercel.redirects).toContainEqual({ source: "/journal", destination: "/learn", statusCode: 301 });
    expect(app).not.toContain('"/blog"');
    expect(PUBLIC_STATIC_ROUTES).not.toContain("/blog");
    expect(app).not.toContain('"/articles"');
    expect(PUBLIC_STATIC_ROUTES).not.toContain("/articles");
    expect(app).not.toContain('"/insights"');
    expect(PUBLIC_STATIC_ROUTES).not.toContain("/insights");
  });
});

describe("Cytomaxes vs Cytogens merged into the What Are article", () => {
  const app = fs.readFileSync(path.join(root, "client/src/App.tsx"), "utf8");
  const whatAre = fs.readFileSync(path.join(root, "client/src/pages/learn/WhatAreKhavinsonPeptides.tsx"), "utf8");
  const faq = fs.readFileSync(path.join(root, "client/src/pages/FAQ.tsx"), "utf8");
  const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  const OLD = "/learn/cytomaxes-vs-cytogens";
  const TARGET = "/learn/what-are-khavinson-peptide-bioregulators#cytomaxes-vs-cytogens";

  it("the standalone page, route, sitemap entry and index card are gone", () => {
    expect(fs.existsSync(path.join(root, "client/src/pages/learn/CytomaxesCytogens.tsx"))).toBe(false);
    expect(app).not.toContain(OLD);
    expect(PUBLIC_STATIC_ROUTES).not.toContain(OLD);
    expect(UNLISTED_ROUTES).not.toContain(OLD);
    expect(LEARN_ARTICLES.map((a) => a.href)).not.toContain(OLD);
  });

  it("the old URL 301s to the merged section", () => {
    expect(vercel.redirects).toContainEqual({ source: OLD, destination: TARGET, statusCode: 301 });
  });

  it("the What Are article has the #cytomaxes-vs-cytogens anchor on the Two Types section", () => {
    // 2026-10-14 rewrite: the anchor sits on the "2. Two types you'll find at Pure Fire" heading.
    expect(whatAre).toMatch(/<h2 id="cytomaxes-vs-cytogens"[^>]*>2\. Two types you'll find at Pure Fire<\/h2>/);
  });

  it("the FAQ has one Cytomaxes vs Cytogens entry linking to the section", () => {
    expect(faq.match(/Cytomaxes and Cytogens\?"/g)).toHaveLength(1);
    expect(faq).toContain(`question: "What's the difference between Cytomaxes and Cytogens?"`);
    expect(faq).toContain(`CYTOMAXES_VS_CYTOGENS_HREF = "${TARGET}"`);
  });
});
