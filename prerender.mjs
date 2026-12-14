/**
 * Build step 3 of 4 (after `vite build` + `vite build --ssr`):
 *
 *  - Prerenders every public page — static pages, certificate pages, Learn
 *    articles and one page per catalog product — so the raw HTML already has
 *    the page's own <title>, meta description, canonical, Open Graph / Twitter
 *    tags and JSON-LD (Product structured data on product pages).
 *  - Prerenders unlisted draft pages (e.g. /how-to-spot-a-fake): real pages
 *    that carry their own noindex and stay out of the sitemap.
 *  - Writes noindex shells for private routes (cart, checkout, account, admin).
 *  - Writes dist/404.html (served by Vercel with a real 404 status for any URL
 *    that is not a page) and dist/sitemap.xml generated from the same catalog.
 *
 * The browser app still mounts with createRoot, so prerendered markup is only
 * what crawlers / link previews see before JavaScript runs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyHead, checkBusinessPhone, checkLiveBundlePage } from "./scripts/prerender-html.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "dist");

/** Private routes that keep their current SSR body (they were prerendered before). */
const PRIVATE_WITH_BODY = new Set(["/cart", "/wishlist"]);

function outPathFor(route) {
  return route === "/"
    ? path.join(distDir, "index.html")
    : path.join(distDir, route.slice(1), "index.html");
}

function writeFile(outPath, contents) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, contents);
}

/**
 * Approved, public reviews grouped by product id, read with the Firebase Admin
 * SDK (same FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY
 * env the api/ routes use). Returns an empty map when credentials are missing
 * or the read fails: no AggregateRating is ever emitted without real reviews.
 */
async function loadApprovedReviews(ssr) {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const byProduct = new Map();
  if (!projectId || !clientEmail || !privateKey) return { byProduct, note: "no Admin credentials, skipped" };
  try {
    const { initializeApp, getApps, cert } = await import("firebase-admin/app");
    const { getFirestore } = await import("firebase-admin/firestore");
    const app =
      getApps().find((a) => a.name === "prerender") ??
      initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) }, "prerender");
    const snap = await getFirestore(app).collection("reviews").where("approved", "==", true).get();
    for (const d of snap.docs) {
      const data = d.data();
      if (!ssr.isPublicReview(data)) continue;
      const r = ssr.toPublicReview(d.id, data);
      const list = byProduct.get(r.productId) ?? [];
      list.push(r);
      byProduct.set(r.productId, list);
    }
    return { byProduct, note: `${snap.size} approved docs` };
  } catch (err) {
    return { byProduct: new Map(), note: `read failed (${err.message}), skipped` };
  }
}

function htmlHasText(page, text) {
  const visible = page.replace(/<script[\s\S]*?<\/script>/gi, " ");
  if (visible.includes(text)) return true;
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return visible.includes(escaped);
}

/** Drop AggregateRating / Review nodes when the same reviews are not visible. */
function stripUnsupportedRating(page) {
  return page.replace(
    /(<script[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/g,
    (whole, open, body, close) => {
      let ld;
      try {
        ld = JSON.parse(body);
      } catch {
        return whole;
      }
      if (!ld || (ld.aggregateRating == null && ld.review == null)) return whole;
      delete ld.aggregateRating;
      delete ld.review;
      return `${open}${JSON.stringify(ld).replace(/</g, "\u003c")}${close}`;
    }
  );
}



function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  if (!m) return null;
  return m[1]
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Fail the build if two indexable prerendered pages share a title or meta description. */
function assertUniqueIndexableHeads() {
  const pages = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "assets") continue;
        walk(full);
        continue;
      }
      if (entry.name !== "index.html") continue;
      const rel = path.relative(distDir, path.dirname(full));
      const route = rel === "" ? "/" : `/${rel.split(path.sep).join("/")}`;
      const html = fs.readFileSync(full, "utf8");
      const titleM = html.match(/<title[^>]*>([^<]*)<\/title>/);
      const title = titleM
        ? titleM[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        : null;
      let description = null;
      let robots = "";
      for (const m of html.matchAll(/<meta\b[^>]*>/g)) {
        const tag = m[0];
        const name = attr(tag, "name");
        const content = attr(tag, "content");
        if (name === "description") description = content;
        else if (name === "robots") robots = content ?? "";
      }
      if (/noindex/i.test(robots)) continue;
      pages.push({ route, title, description });
    }
  };
  walk(distDir);
  const titleMap = new Map();
  const descMap = new Map();
  const missing = [];
  for (const p of pages) {
    if (!p.title || !p.description) missing.push(`${p.route} (title=${!!p.title}, description=${!!p.description})`);
    if (p.title) titleMap.set(p.title, [...(titleMap.get(p.title) ?? []), p.route]);
    if (p.description) descMap.set(p.description, [...(descMap.get(p.description) ?? []), p.route]);
  }
  const titleDups = [...titleMap.entries()].filter(([, routes]) => routes.length > 1);
  const descDups = [...descMap.entries()].filter(([, routes]) => routes.length > 1);
  const problems = [];
  if (missing.length) problems.push(`missing title or description:\n  ${missing.join("\n  ")}`);
  if (titleDups.length) problems.push(`duplicate titles:\n  ${titleDups.map(([t, r]) => `${JSON.stringify(t)} → ${r.join(", ")}`).join("\n  ")}`);
  if (descDups.length) problems.push(`duplicate descriptions:\n  ${descDups.map(([d, r]) => `${JSON.stringify(d)} → ${r.join(", ")}`).join("\n  ")}`);
  if (problems.length) throw new Error(`Indexable prerendered pages must have unique titles and meta descriptions.\n${problems.join("\n")}`);
  console.log(`SEO uniqueness: ${pages.length} indexable pages, all titles and descriptions unique`);
}

async function prerender() {
  const ssr = await import(path.join(distDir, "server/entry-server.js"));
  // Resolve lazy route modules so renderToString never suspends and every
  // prerendered page still contains its full body.
  await ssr.preloadAllLazyPages();
  const template = fs.readFileSync(path.join(distDir, "index.html"), "utf-8");
  const buildDate = new Date().toISOString().slice(0, 10);

  /** SSR one route. `withBody: false` keeps an empty #root (head tags only). */
  function renderRoute(route, { product = null, reviews = null, withBody = true } = {}) {
    let html = "";
    let helmet = null;
    try {
      const result = ssr.render(route, { product, reviews });
      html = result.html;
      helmet = result.helmet;
    } catch (err) {
      console.warn(`Warning: SSR render failed for ${route}, using shell HTML:`, err.message);
    }
    const page = withBody
      ? template.replace(`<div id="root"></div>`, `<div id="root">${html}</div>`)
      : template;
    return applyHead(page, helmet);
  }

  // ── Catalog (Firestore live prices, code-catalog fallback) ────────────────
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID;
  const catalog = await ssr.loadSeoCatalog({ projectId });
  console.log(`SEO catalog: ${catalog.entries.length} products (${catalog.note})`);

  // ── Public static pages + certificate pages ───────────────────────────────
  const certificateRoutes = ssr.publishedCertificates.map((c) => `/authenticity/${c.slug}`);
  const publicRoutes = [...ssr.PUBLIC_STATIC_ROUTES, ...certificateRoutes];
  for (const route of publicRoutes) {
    writeFile(outPathFor(route), renderRoute(route));
    console.log(`Prerendered: ${route}`);
  }

  // ── Unlisted public pages (drafts: noindex set by the page, not in sitemap) ─
  for (const route of ssr.UNLISTED_ROUTES) {
    writeFile(outPathFor(route), renderRoute(route));
    console.log(`Prerendered (unlisted): ${route}`);
  }

  // ── Batch Passport pages (/batch-passport/<product>-<lot>): QR targets ────
  // Thin pages: each carries noindex,follow (set by the page) and stays out of
  // the sitemap. The /batch-passport lookup itself is a public static route.
  const batchProblems = [];
  for (const route of ssr.BATCH_ROUTES) {
    const page = renderRoute(route);
    if (!/<meta[^>]*name="robots"[^>]*noindex/.test(page)) batchProblems.push(`${route}: missing noindex`);
    if (!page.includes('data-testid="batch-card"')) batchProblems.push(`${route}: batch details not rendered`);
    writeFile(outPathFor(route), page);
  }
  if (batchProblems.length) throw new Error(`Batch Passport pages:\n${batchProblems.join("\n")}`);
  console.log(`Prerendered (noindex, not in sitemap): ${ssr.BATCH_ROUTES.length} Batch Passport pages`);

  // ── Khavinson Peptides List + body-system pages (/products/system/<slug>) ─
  // Rendered from client/src/data/bodySystems.ts. While CATEGORY_PAGES_LIVE is
  // false each page carries noindex and stays out of the sitemap.
  const categoryProblems = [];
  for (const route of ssr.CATEGORY_ROUTES) {
    const page = renderRoute(route);
    if (!page.includes('"@type":"CollectionPage"')) categoryProblems.push(`${route}: no CollectionPage JSON-LD`);
    if (!page.includes('"@type":"BreadcrumbList"')) categoryProblems.push(`${route}: no BreadcrumbList JSON-LD`);
    const noindex = /<meta[^>]*name="robots"[^>]*noindex/.test(page);
    if (noindex === ssr.CATEGORY_PAGES_LIVE) categoryProblems.push(`${route}: noindex=${noindex} but CATEGORY_PAGES_LIVE=${ssr.CATEGORY_PAGES_LIVE}`);
    writeFile(outPathFor(route), page);
  }
  if (categoryProblems.length) throw new Error(`Category pages:\n${categoryProblems.join("\n")}`);
  console.log(
    `Prerendered${ssr.CATEGORY_PAGES_LIVE ? "" : " (noindex, not in sitemap)"}: ${ssr.CATEGORY_ROUTES.length} category pages`
  );

  // ── Product pages ─────────────────────────────────────────────────────────
  const reviews = await loadApprovedReviews(ssr);
  console.log(`Reviews for AggregateRating: ${reviews.note}`);
  const rated = [];
  const missingLd = [];
  for (const { product } of catalog.entries) {
    const route = ssr.productPath(product.id);
    const productReviews = ssr.visibleProductReviews(product.id, reviews.byProduct.get(product.id) ?? []);
    let page = renderRoute(route, { product, reviews: productReviews });
    // Only the reviews the page renders up front (the rest sit behind "Show all") must be visible.
    // A star-only review has no text, so its reviewer name is the visible marker.
    const visible =
      productReviews.length > 0 &&
      productReviews.slice(0, ssr.INITIAL_VISIBLE_REVIEWS).every((r) => htmlHasText(page, r.text || r.displayName));
    if (!visible) page = stripUnsupportedRating(page);
    else rated.push(product.id);
    if (!page.includes('"@type":"Product"')) missingLd.push(product.id);
    writeFile(outPathFor(route), page);
  }
  console.log(`Prerendered: ${catalog.entries.length} product pages under /products/<id>`);
  console.log(`AggregateRating kept for ${rated.length} product(s) whose reviews are visible${rated.length ? `: ${rated.join(", ")}` : ""}`);
  if (missingLd.length) {
    console.warn(`Warning: no Product JSON-LD rendered for: ${missingLd.join(", ")}`);
  }

  // ── Prime Peptide mixed bundles (/bundles/<slug>, shared/mixed-bundles.ts) ─
  // Only bundles with live: true are prerendered, sitemap-listed and added to
  // llms.txt; drafts get no file (Vercel serves 404.html). A live page that is
  // missing its H1, head tags, canonical or valid JSON-LD fails the build.
  const bundleProblems = [];
  for (const route of ssr.liveBundleRoutes()) {
    const bundle = ssr.getMixedBundle(route.split("/").pop());
    const head = ssr.bundleHead(bundle);
    const page = renderRoute(route);
    for (const problem of checkLiveBundlePage(page, {
      name: bundle.name,
      title: head.title,
      description: head.description,
      canonical: ssr.canonicalUrl(route),
      priceUSD: bundle.priceUSD,
      imageCount: bundle.productIds.length + 1, // lifestyle photo + every bottle photo
    })) bundleProblems.push(`${route}: ${problem}`);
    const lifestyle = ssr.bundleLifestyleImage(bundle.slug);
    if (!fs.existsSync(path.join(distDir, lifestyle))) bundleProblems.push(`${route}: lifestyle image ${lifestyle} missing from the build`);
    writeFile(outPathFor(route), page);
  }
  if (bundleProblems.length) throw new Error(`Bundle pages:\n${bundleProblems.join("\n")}`);
  console.log(`Prerendered: ${ssr.liveBundleRoutes().length} live bundle pages under /bundles/<slug>`);
  const llmsExtra = ssr.llmsBundleSection();
  if (llmsExtra) {
    const llmsPath = path.join(distDir, "llms.txt");
    fs.writeFileSync(llmsPath, fs.readFileSync(llmsPath, "utf8").replace(/\s*$/, "\n") + llmsExtra);
    console.log("llms.txt: added live bundles");
  }

  // ── Private routes (noindex) ──────────────────────────────────────────────
  for (const route of Object.keys(ssr.PRIVATE_ROUTES)) {
    writeFile(outPathFor(route), renderRoute(route, { withBody: PRIVATE_WITH_BODY.has(route) }));
    console.log(`Prerendered (noindex): ${route}`);
  }

  // ── Customer review form, one noindex shell per product (/review/<id>) ───
  // Not in the sitemap. The page sets its own noindex; without a file here
  // Vercel would serve 404.html for the link Julia sends customers.
  for (const { product } of catalog.entries) {
    const route = `/review/${product.id}`;
    writeFile(outPathFor(route), renderRoute(route, { withBody: false }));
  }
  console.log(`Prerendered (noindex): ${catalog.entries.length} review forms under /review/<id>`);

  // ── 404 page (Vercel serves dist/404.html with status 404) ───────────────
  writeFile(path.join(distDir, "404.html"), renderRoute("/404"));
  console.log("Prerendered: 404.html");

  // ── Business phone: new number on home (footer + Organization JSON-LD) and
  //    /contact; the old (315) number must not appear in any built page. ────
  {
    const phone = ssr.BUSINESS_PHONE;
    const problems = [];
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const f = path.join(dir, e.name);
      return e.isDirectory() ? walk(f) : f.endsWith(".html") ? [f] : [];
    });
    for (const f of walk(distDir)) {
      for (const pr of checkBusinessPhone(fs.readFileSync(f, "utf8"), phone)) problems.push(`${path.relative(distDir, f)}: ${pr}`);
    }
    for (const [route, opts] of [["/", { link: true, jsonLd: true }], ["/contact", { link: true }]]) {
      const html = fs.readFileSync(outPathFor(route), "utf8");
      for (const pr of checkBusinessPhone(html, phone, opts)) problems.push(`${route}: ${pr}`);
    }
    if (problems.length) throw new Error(`Business phone:\n${problems.join("\n")}`);
    console.log(`Business phone ${phone.display} checked on all prerendered pages`);
  }

  // ── sitemap.xml ───────────────────────────────────────────────────────────
  const sitemapEntries = [
    ...publicRoutes.map((route) => ({ path: route, lastmod: buildDate })),
    // Off until CATEGORY_PAGES_LIVE (client/src/data/bodySystems.ts) is true.
    ...(ssr.CATEGORY_PAGES_LIVE ? ssr.CATEGORY_ROUTES.map((route) => ({ path: route, lastmod: buildDate })) : []),
    // Live bundles only (shared/mixed-bundles.ts).
    ...ssr.liveBundleRoutes().map((route) => ({ path: route, lastmod: buildDate })),
    ...catalog.entries.map(({ product, updatedAt }) => ({
      path: ssr.productPath(product.id),
      lastmod: updatedAt ? ssr.w3cDate(updatedAt) : buildDate,
    })),
  ];
  fs.writeFileSync(path.join(distDir, "sitemap.xml"), ssr.buildSitemapXml(sitemapEntries));
  console.log(`Wrote sitemap.xml (${sitemapEntries.length} URLs)`);

  assertUniqueIndexableHeads();
}

prerender().catch((err) => {
  console.error("Prerender failed:", err);
  process.exit(1);
});
