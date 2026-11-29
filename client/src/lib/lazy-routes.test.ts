import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadersForPath } from "./lazyRoutes";

const root = path.resolve(__dirname, "../../..");

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("route-level code splitting", () => {
  it("keeps home, shop, PDP, cart, and checkout as static imports in App", () => {
    const app = read("client/src/App.tsx");
    expect(app).toContain('import Index from "./pages/Index"');
    expect(app).toContain('import Products from "./pages/Products"');
    expect(app).toContain('import ProductDetail from "./pages/ProductDetail"');
    expect(app).toContain('import Cart from "./pages/Cart"');
    expect(app).toContain('import Checkout from "./pages/Checkout"');
    expect(app).toContain('import CheckoutSuccess from "./pages/CheckoutSuccess"');
    // Not loaded as static page modules from App
    expect(app).not.toMatch(/import About from /);
    expect(app).not.toMatch(/import Science from /);
    expect(app).not.toMatch(/import FAQ from /);
    expect(app).not.toMatch(/import Journal from /);
    expect(app).not.toMatch(/import Login from /);
    expect(app).not.toMatch(/import Dashboard from /);
    expect(app).not.toMatch(/import AIAssistant from /);
    expect(app).not.toMatch(/import Admin from /);
    expect(app).not.toMatch(/import DailyFirePopup from /);
    expect(app).toContain('from "./lib/lazyRoutes"');
    expect(app).toContain("DailyFireLazy");
  });

  it("preloads the matching lazy page for a direct load, and none for eager routes", () => {
    expect(loadersForPath("/").length).toBe(0);
    expect(loadersForPath("/products").length).toBe(0);
    expect(loadersForPath("/products/cerluten").length).toBe(0);
    expect(loadersForPath("/cart").length).toBe(0);
    expect(loadersForPath("/checkout").length).toBe(0);
    expect(loadersForPath("/checkout/success").length).toBe(0);

    expect(loadersForPath("/about").length).toBe(1);
    expect(loadersForPath("/faq").length).toBe(1);
    expect(loadersForPath("/science").length).toBe(1);
    expect(loadersForPath("/research").length).toBe(1);
    expect(loadersForPath("/learn").length).toBe(1);
    expect(loadersForPath("/learn/what-are-khavinson-peptide-bioregulators").length).toBe(1);
    expect(loadersForPath("/login").length).toBe(1);
    expect(loadersForPath("/dashboard").length).toBe(1);
    expect(loadersForPath("/admin/products").length).toBe(1);
    expect(loadersForPath("/privacy").length).toBe(1);
    expect(loadersForPath("/review/cerluten").length).toBe(1);
    expect(loadersForPath("/ai-assistant").length).toBe(1);
  });

  it("boots only after preloadForPath and prerender preloads every lazy page", () => {
    const main = read("client/src/main.tsx");
    expect(main).toContain("preloadForPath(window.location.pathname)");
    expect(main).toContain(".then(mount, mount)");
    const prerender = read("prerender.mjs");
    expect(prerender).toContain("await ssr.preloadAllLazyPages()");
  });
});
