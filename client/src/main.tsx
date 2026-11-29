import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import App from "./App";
import "./index.css";
import { preloadForPath } from "./lib/lazyRoutes";

const rootEl = document.getElementById("root")!;

function mount() {
  createRoot(rootEl).render(
    <HelmetProvider>
      <App />
    </HelmetProvider>
  );
}

// Keep prerendered HTML visible until the current route's page chunk is ready.
// Eager routes (home, shop, PDP, cart, checkout) resolve immediately.
preloadForPath(window.location.pathname).then(mount, mount);
