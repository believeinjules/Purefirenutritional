import ReactDOMServer from "react-dom/server";
import { Router } from "wouter";
import helmetPkg from "react-helmet-async";
const { HelmetProvider } = helmetPkg as any;
import App from "./App";
import { SeoProductContext } from "./components/seo/SeoProductContext";
import { ReviewSeedContext } from "./components/reviews/ReviewSeedContext";
import type { SeoProduct } from "./lib/seo";
import type { PublicReview } from "@shared/reviews";

// Build-time helpers for prerender.mjs (sitemap, product pages, route lists).
export { loadSeoCatalog } from "@shared/seo-catalog";
export { publishedCertificates } from "./data/certificates";
export { PRIVATE_ROUTES, SITE_URL, productPath, productHead } from "./lib/seo";
export { PUBLIC_STATIC_ROUTES, UNLISTED_ROUTES, buildSitemapXml, w3cDate } from "./lib/seo/sitemap";
export { CATEGORY_ROUTES, CATEGORY_PAGES_LIVE } from "./data/bodySystems";
export { BATCH_ROUTES } from "@shared/batches";
export { canonicalUrl } from "./lib/seo";
export { bundleLifestyleImage, getMixedBundle } from "@shared/mixed-bundles";
import { BUSINESS_PHONE_DISPLAY, BUSINESS_PHONE_HREF, BUSINESS_PHONE_SCHEMA } from "@shared/contact-phone";
export const BUSINESS_PHONE = { display: BUSINESS_PHONE_DISPLAY, href: BUSINESS_PHONE_HREF, schema: BUSINESS_PHONE_SCHEMA };
export { bundleHead, liveBundleRoutes, llmsBundleSection } from "./lib/seo/bundle";
export { preloadAllLazyPages, preloadForPath } from "./lib/lazyRoutes";
export { isPublicReview, toPublicReview, summarize as summarizeReviews, visibleProductReviews, INITIAL_VISIBLE_REVIEWS } from "@shared/reviews";

// Simple static location hook for SSR — no useSyncExternalStore needed
function makeStaticHook(path: string) {
  const hook = () => [path, () => {}] as [string, (to: string) => void];
  hook.searchHook = () => "";
  return hook;
}

export function render(
  url: string,
  options?: { product?: SeoProduct | null; reviews?: PublicReview[] | null }
): { html: string; helmet: any } {
  const helmetContext: any = {};

  const html = ReactDOMServer.renderToString(
    <HelmetProvider context={helmetContext}>
      <SeoProductContext.Provider value={options?.product ?? null}>
        <ReviewSeedContext.Provider value={options?.reviews ?? null}>
          <Router hook={makeStaticHook(url)}>
            <App />
          </Router>
        </ReviewSeedContext.Provider>
      </SeoProductContext.Provider>
    </HelmetProvider>
  );

  return { html, helmet: helmetContext.helmet };
}
