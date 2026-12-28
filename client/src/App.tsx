import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Redirect, Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { CartProvider } from "./contexts/CartContext";
import { AuthProvider } from "./contexts/AuthContext";
import { WishlistProvider } from "./contexts/WishlistContext";
import { CompareProvider } from "./contexts/CompareContext";
import CompareTray from "./components/compare/CompareTray";
import CompareWithPepita from "./components/compare/CompareWithPepita";

// Eager pages: home, shop (incl. category/list), PDP, cart, checkout.
import Index from "./pages/Index";
import Products from "./pages/Products";
import ProductDetail from "./pages/ProductDetail";
import BrowseCategoryPage from "./pages/BrowseCategoryPage";
import SystemsLanding from "./pages/SystemsLanding";
import KhavinsonPeptidesList from "./pages/KhavinsonPeptidesList";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import CheckoutSuccess from "./pages/CheckoutSuccess";
import Peptalk from "./pages/Peptalk";
import RequireAdmin from "./components/RequireAdmin";
import Wishlist from "./pages/Wishlist";
import { lazy, Suspense } from "react";
// DEV-only mock moderation preview (dropped from production builds).
const DevReviewsAdminPreview = import.meta.env.DEV ? lazy(() => import("./pages/review/DevReviewsAdminPreview")) : null;
import SiteSeo from "./components/seo/SiteSeo";
import ScrollToTop from "./components/ScrollToTop";
import DailyFireLazy from "./components/promo/DailyFireLazy";
import Documentation from "./pages/Documentation";
import DocumentationDetail from "./pages/DocumentationDetail";
import {
  AIAssistant,
  About,
  Admin,
  ArticleBioregulatorOrganPairings,
  ArticleBuyKhavinsonUSA,
  ArticleCytomaxesCytogensGlossary,
  ArticleHowToChooseRetailer,
  ArticleKhavinsonPeptides,
  ArticleOralVsInjectableDelivery,
  ArticlePeptidesInContext,
  ArticlePerimenopauseOralEvidence,
  ArticleRegistrationVsCoa,
  ArticleResearchVsFdaApproval,
  ArticleRevilabMlComparison,
  ArticleVesugenResearchSafety,
  ArticleWhyBuyFromPureFire,
  AuthAction,
  AuthorizedRetailer,
  Dashboard,
  FAQ,
  Journal,
  Login,
  PrivacyPolicy,
  ProductManager,
  ReturnsPolicy,
  ReviewManager,
  Science,
  ShippingPolicy,
  Signup,
  TermsPolicy,
  WriteReview,
} from "./lib/lazyRoutes";
// Draft page: noindex, not in nav/sitemap until its copy is confirmed.
import HowToSpotAFake from "./pages/HowToSpotAFake";
import Contact from "./pages/Contact";
import { BatchPassportLookup, BatchPassportDetail } from "./pages/BatchPassport";
// Prime Peptide mixed bundles: draft (live: false) pages render only in a VITE_BUNDLE_PREVIEW=1 build.
import BundleDetail from "./pages/BundleDetail";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Index} />
      <Route path="/products" component={Products} />
      {/* Category pages: registered before /products/:id */}
      <Route path="/products/system" component={SystemsLanding} />
      <Route path="/products/system/:slug">{() => <BrowseCategoryPage kind="system" />}</Route>
      <Route path="/products/collection/:slug">{() => <BrowseCategoryPage kind="collection" />}</Route>
      <Route path="/products/goal/:slug">{() => <BrowseCategoryPage kind="goal" />}</Route>
      <Route path="/khavinson-peptides-list" component={KhavinsonPeptidesList} />
      <Route path="/product/:id" component={ProductDetail} />
      <Route path="/products/:id" component={ProductDetail} />
      <Route path="/bundles/:slug" component={BundleDetail} />
      <Route path="/cart" component={Cart} />
      <Route path="/checkout" component={Checkout} />
      <Route path="/checkout/success" component={CheckoutSuccess} />
      <Route path="/ai-assistant" component={AIAssistant} />
      <Route path="/faq" component={FAQ} />
      <Route path="/contact" component={Contact} />
      <Route path="/batch-passport" component={BatchPassportLookup} />
      <Route path="/batch-passport/:key" component={BatchPassportDetail} />
      <Route path="/science" component={Science} />
      <Route path="/research" component={Science} />
      <Route path="/about" component={About} />
      <Route path="/about/authorized-retailer" component={AuthorizedRetailer} />
      <Route path="/authenticity" component={Documentation} />
      <Route path="/authenticity/:slug" component={DocumentationDetail} />
      <Route path="/login" component={Login} />
      <Route path="/signup" component={Signup} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/orders" component={Dashboard} />
      <Route path="/auth/action" component={AuthAction} />
      <Route path="/peptalk" component={Peptalk} />
      <Route path="/admin">
        {() => (
          <RequireAdmin>
            <Admin />
          </RequireAdmin>
        )}
      </Route>
      <Route path="/admin/products">
        {() => (
          <RequireAdmin>
            <ProductManager />
          </RequireAdmin>
        )}
      </Route>
      <Route path="/admin/reviews">
        {() => (
          <RequireAdmin>
            <ReviewManager />
          </RequireAdmin>
        )}
      </Route>
      <Route path="/wishlist" component={Wishlist} />
      {/* Customer review form (noindex; link sent by Julia) */}
      <Route path="/review" component={WriteReview} />
      <Route path="/review/:slug" component={WriteReview} />
      {DevReviewsAdminPreview && (
        <Route path="/__dev/reviews-admin">
          {() => (
            <Suspense fallback={null}>
              <DevReviewsAdminPreview />
            </Suspense>
          )}
        </Route>
      )}
      <Route path="/learn" component={Journal} />
      <Route path="/journal">
        <Redirect to="/learn" replace />
      </Route>
      <Route path="/learn/what-are-khavinson-peptide-bioregulators" component={ArticleKhavinsonPeptides} />
      <Route path="/learn/buy-khavinson-peptides-usa" component={ArticleBuyKhavinsonUSA} />
      <Route path="/learn/peptides-in-context-systems-view" component={ArticlePeptidesInContext} />
      <Route path="/learn/khavinson-bioregulators-perimenopause-oral-evidence" component={ArticlePerimenopauseOralEvidence} />
      <Route path="/learn/why-buy-khavinson-peptides-from-pure-fire" component={ArticleWhyBuyFromPureFire} />
      <Route path="/learn/khavinson-peptide-bioregulators-research-vs-fda-approval" component={ArticleResearchVsFdaApproval} />
      <Route path="/learn/oral-vs-injectable-peptide-bioregulators-digestion-delivery" component={ArticleOralVsInjectableDelivery} />
      <Route path="/learn/bioregulator-organ-pairings-mechanism-vs-evidence" component={ArticleBioregulatorOrganPairings} />
      <Route path="/learn/cytomaxes-cytogens-a-numbers-glossary" component={ArticleCytomaxesCytogensGlossary} />
      <Route path="/learn/registration-certificate-vs-certificate-of-analysis" component={ArticleRegistrationVsCoa} />
      <Route path="/learn/how-to-choose-a-peptide-bioregulator-retailer" component={ArticleHowToChooseRetailer} />
      <Route path="/learn/vesugen-research-safety" component={ArticleVesugenResearchSafety} />
      <Route path="/learn/revilab-ml-01-vs-ml-03" component={ArticleRevilabMlComparison} />
      <Route path="/how-to-spot-a-fake" component={HowToSpotAFake} />
      <Route path="/privacy" component={PrivacyPolicy} />
      <Route path="/terms" component={TermsPolicy} />
      <Route path="/shipping" component={ShippingPolicy} />
      <Route path="/returns" component={ReturnsPolicy} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <AuthProvider>
          <CartProvider>
            <WishlistProvider>
              <CompareProvider>
              <TooltipProvider>
                {/* Top offset keeps the add-to-cart toast (top-center) under the 80px sticky header. */}
                <Toaster offset={{ top: 92 }} mobileOffset={{ top: 92 }} />
                <SiteSeo />
                <ScrollToTop />
                <Router />
                {/* Overlay only; popup code loads after mount. */}
                <DailyFireLazy />
                <CompareTray />
                <CompareWithPepita />
              </TooltipProvider>
              </CompareProvider>
            </WishlistProvider>
          </CartProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
