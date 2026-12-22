import { preloadLazy, lazyPage } from "./lazyPage";

/**
 * Route-level code splitting for non-critical pages.
 * Home, shop (including category/list pages), PDP, cart, and checkout stay eager.
 */

export const loadJournal = () => import("@/pages/Journal");
export const loadScience = () => import("@/pages/Science");
export const loadAbout = () => import("@/pages/About");
export const loadAuthorizedRetailer = () => import("@/pages/AuthorizedRetailer");
export const loadFAQ = () => import("@/pages/FAQ");
export const loadAIAssistant = () => import("@/pages/AIAssistant");
export const loadLogin = () => import("@/pages/Login");
export const loadSignup = () => import("@/pages/Signup");
export const loadDashboard = () => import("@/pages/Dashboard");
export const loadAuthAction = () => import("@/pages/AuthAction");
export const loadAdmin = () => import("@/pages/Admin");
export const loadProductManager = () => import("@/pages/admin/ProductManager");
export const loadReviewManager = () => import("@/pages/admin/ReviewManager");
export const loadWriteReview = () => import("@/pages/review/WriteReview");
export const loadPrivacy = () => import("@/pages/policies/Privacy");
export const loadTerms = () => import("@/pages/policies/Terms");
export const loadShipping = () => import("@/pages/policies/Shipping");
export const loadReturns = () => import("@/pages/policies/Returns");

export const loadArticleKhavinsonPeptides = () => import("@/pages/learn/WhatAreKhavinsonPeptides");
export const loadArticleBuyKhavinsonUSA = () => import("@/pages/learn/BuyKhavinsonUSA");
export const loadArticlePeptidesInContext = () => import("@/pages/learn/PeptidesInContext");
export const loadArticlePerimenopauseOralEvidence = () => import("@/pages/learn/PerimenopauseOralEvidence");
export const loadArticleWhyBuyFromPureFire = () => import("@/pages/learn/WhyBuyFromPureFire");
export const loadArticleResearchVsFdaApproval = () => import("@/pages/learn/ResearchVsFdaApproval");
export const loadArticleOralVsInjectableDelivery = () => import("@/pages/learn/OralVsInjectableDelivery");
export const loadArticleBioregulatorOrganPairings = () => import("@/pages/learn/BioregulatorOrganPairings");
export const loadArticleCytomaxesCytogensGlossary = () => import("@/pages/learn/CytomaxesCytogensGlossary");
export const loadArticleRegistrationVsCoa = () => import("@/pages/learn/RegistrationVsCoa");
export const loadArticleHowToChooseRetailer = () => import("@/pages/learn/HowToChooseRetailer");
export const loadArticleVesugenResearchSafety = () => import("@/pages/learn/VesugenResearchSafety");
export const loadArticleRevilabMlComparison = () => import("@/pages/learn/RevilabMlComparison");

export const Journal = lazyPage(loadJournal);
export const Science = lazyPage(loadScience);
export const About = lazyPage(loadAbout);
export const AuthorizedRetailer = lazyPage(loadAuthorizedRetailer);
export const FAQ = lazyPage(loadFAQ);
export const AIAssistant = lazyPage(loadAIAssistant);
export const Login = lazyPage(loadLogin);
export const Signup = lazyPage(loadSignup);
export const Dashboard = lazyPage(loadDashboard);
export const AuthAction = lazyPage(loadAuthAction);
export const Admin = lazyPage(loadAdmin);
export const ProductManager = lazyPage(loadProductManager);
export const ReviewManager = lazyPage(loadReviewManager);
export const WriteReview = lazyPage(loadWriteReview);
export const PrivacyPolicy = lazyPage(loadPrivacy);
export const TermsPolicy = lazyPage(loadTerms);
export const ShippingPolicy = lazyPage(loadShipping);
export const ReturnsPolicy = lazyPage(loadReturns);
export const ArticleKhavinsonPeptides = lazyPage(loadArticleKhavinsonPeptides);
export const ArticleBuyKhavinsonUSA = lazyPage(loadArticleBuyKhavinsonUSA);
export const ArticlePeptidesInContext = lazyPage(loadArticlePeptidesInContext);
export const ArticlePerimenopauseOralEvidence = lazyPage(loadArticlePerimenopauseOralEvidence);
export const ArticleWhyBuyFromPureFire = lazyPage(loadArticleWhyBuyFromPureFire);
export const ArticleResearchVsFdaApproval = lazyPage(loadArticleResearchVsFdaApproval);
export const ArticleOralVsInjectableDelivery = lazyPage(loadArticleOralVsInjectableDelivery);
export const ArticleBioregulatorOrganPairings = lazyPage(loadArticleBioregulatorOrganPairings);
export const ArticleCytomaxesCytogensGlossary = lazyPage(loadArticleCytomaxesCytogensGlossary);
export const ArticleRegistrationVsCoa = lazyPage(loadArticleRegistrationVsCoa);
export const ArticleHowToChooseRetailer = lazyPage(loadArticleHowToChooseRetailer);
export const ArticleVesugenResearchSafety = lazyPage(loadArticleVesugenResearchSafety);
export const ArticleRevilabMlComparison = lazyPage(loadArticleRevilabMlComparison);

const LEARN_ARTICLES: Record<string, () => Promise<unknown>> = {
  "/learn/what-are-khavinson-peptide-bioregulators": loadArticleKhavinsonPeptides,
  "/learn/buy-khavinson-peptides-usa": loadArticleBuyKhavinsonUSA,
  "/learn/peptides-in-context-systems-view": loadArticlePeptidesInContext,
  "/learn/khavinson-bioregulators-perimenopause-oral-evidence": loadArticlePerimenopauseOralEvidence,
  "/learn/why-buy-khavinson-peptides-from-pure-fire": loadArticleWhyBuyFromPureFire,
  "/learn/khavinson-peptide-bioregulators-research-vs-fda-approval": loadArticleResearchVsFdaApproval,
  "/learn/oral-vs-injectable-peptide-bioregulators-digestion-delivery": loadArticleOralVsInjectableDelivery,
  "/learn/bioregulator-organ-pairings-mechanism-vs-evidence": loadArticleBioregulatorOrganPairings,
  "/learn/cytomaxes-cytogens-a-numbers-glossary": loadArticleCytomaxesCytogensGlossary,
  "/learn/registration-certificate-vs-certificate-of-analysis": loadArticleRegistrationVsCoa,
  "/learn/how-to-choose-a-peptide-bioregulator-retailer": loadArticleHowToChooseRetailer,
  "/learn/vesugen-research-safety": loadArticleVesugenResearchSafety,
  "/learn/revilab-ml-01-vs-ml-03": loadArticleRevilabMlComparison,
};

const EXACT_LOADERS: Record<string, () => Promise<unknown>> = {
  "/learn": loadJournal,
  "/journal": loadJournal,
  "/science": loadScience,
  "/research": loadScience,
  "/about": loadAbout,
  "/about/authorized-retailer": loadAuthorizedRetailer,
  "/faq": loadFAQ,
  "/ai-assistant": loadAIAssistant,
  "/login": loadLogin,
  "/signup": loadSignup,
  "/dashboard": loadDashboard,
  "/orders": loadDashboard,
  "/auth/action": loadAuthAction,
  "/admin": loadAdmin,
  "/admin/products": loadProductManager,
  "/admin/reviews": loadReviewManager,
  "/review": loadWriteReview,
  "/privacy": loadPrivacy,
  "/terms": loadTerms,
  "/shipping": loadShipping,
  "/returns": loadReturns,
  ...LEARN_ARTICLES,
};

/** Every lazy importer, for prerender (renderToString must not suspend). */
export const ALL_LAZY_IMPORTERS = [
  loadJournal,
  loadScience,
  loadAbout,
  loadAuthorizedRetailer,
  loadFAQ,
  loadAIAssistant,
  loadLogin,
  loadSignup,
  loadDashboard,
  loadAuthAction,
  loadAdmin,
  loadProductManager,
  loadReviewManager,
  loadWriteReview,
  loadPrivacy,
  loadTerms,
  loadShipping,
  loadReturns,
  loadArticleKhavinsonPeptides,
  loadArticleBuyKhavinsonUSA,
  loadArticlePeptidesInContext,
  loadArticlePerimenopauseOralEvidence,
  loadArticleWhyBuyFromPureFire,
  loadArticleResearchVsFdaApproval,
  loadArticleOralVsInjectableDelivery,
  loadArticleBioregulatorOrganPairings,
  loadArticleCytomaxesCytogensGlossary,
  loadArticleRegistrationVsCoa,
  loadArticleHowToChooseRetailer,
  loadArticleVesugenResearchSafety,
  loadArticleRevilabMlComparison,
];

function normalizePath(pathname: string): string {
  if (!pathname) return "/";
  const noQuery = pathname.split("?")[0].split("#")[0];
  if (noQuery === "/") return "/";
  return noQuery.replace(/\/+$/, "") || "/";
}

export function loadersForPath(pathname: string): Array<() => Promise<unknown>> {
  const path = normalizePath(pathname);
  const exact = EXACT_LOADERS[path];
  if (exact) return [exact];
  if (path.startsWith("/review/")) return [loadWriteReview];
  return [];
}

export function preloadForPath(pathname: string): Promise<unknown> {
  const loaders = loadersForPath(pathname);
  if (loaders.length === 0) return Promise.resolve();
  return Promise.all(loaders.map((load) => preloadLazy(load as any)));
}

export function preloadAllLazyPages(): Promise<unknown> {
  return Promise.all(ALL_LAZY_IMPORTERS.map((load) => preloadLazy(load as any)));
}

/** Paths this pass keeps in the main eager bundle (not an exhaustive router). */
export const EAGER_ROUTE_PREFIXES = [
  "/",
  "/products",
  "/product/",
  "/cart",
  "/checkout",
  "/bundles/",
] as const;
