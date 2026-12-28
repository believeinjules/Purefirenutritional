import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useSearch } from "wouter";

/**
 * Client-side route changes (wouter pushState) keep the previous scroll
 * position, so a link clicked near the bottom of a page — typically a footer
 * link — opened the next page part-way down or at its bottom.
 *
 * Rules:
 * - Forward navigation to another page (pushState, incl. programmatic
 *   navigate) starts at the top.
 * - A URL with #hash scrolls to that element when it exists (otherwise the
 *   page's own hash handling, or the top, applies).
 * - Back/forward (popstate) is left to the browser, which restores the
 *   previous scroll position.
 * - replaceState updates (shop system filter syncing ?system=) keep the
 *   current position.
 * - The first render is left alone so full page loads keep native behavior.
 */

type HistoryAction = "push" | "replace" | "pop" | null;

let lastAction: HistoryAction = null;
let patched = false;

function trackHistoryActions() {
  if (patched || typeof window === "undefined") return;
  patched = true;
  const { pushState, replaceState } = window.history;
  window.history.pushState = function (...args: Parameters<History["pushState"]>) {
    lastAction = "push";
    return pushState.apply(this, args);
  };
  window.history.replaceState = function (...args: Parameters<History["replaceState"]>) {
    lastAction = "replace";
    return replaceState.apply(this, args);
  };
  window.addEventListener("popstate", () => {
    lastAction = "pop";
  });
}

function scrollToTop() {
  window.scrollTo(0, 0);
}

function hashTarget(): HTMLElement | null {
  const hash = window.location.hash;
  if (hash.length < 2) return null;
  let id = hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // Keep the raw fragment if it is not valid percent-encoding.
  }
  return document.getElementById(id);
}

export default function ScrollToTop() {
  const [pathname] = useLocation();
  const search = useSearch();
  const firstRender = useRef(true);

  useEffect(() => {
    trackHistoryActions();
  }, []);
  // Patch before the first navigation can happen.
  trackHistoryActions();

  useLayoutEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const action = lastAction;
    lastAction = null;
    if (action === "pop" || action === "replace") return;

    if (window.location.hash.length > 1) {
      const target = hashTarget();
      if (target) {
        target.scrollIntoView();
        return;
      }
      // Target not rendered yet (lazy route or data still loading): start at
      // the top, then scroll to it once it appears, unless the user scrolls.
      scrollToTop();
      let cancelled = false;
      const cancel = () => {
        cancelled = true;
      };
      window.addEventListener("wheel", cancel, { passive: true, once: true });
      window.addEventListener("touchmove", cancel, { passive: true, once: true });
      window.addEventListener("keydown", cancel, { once: true });
      const started = performance.now();
      const tick = () => {
        if (cancelled) return cleanup();
        const el = hashTarget();
        if (el) {
          el.scrollIntoView();
          return cleanup();
        }
        if (performance.now() - started > 2000) return cleanup();
        timer = window.setTimeout(tick, 50);
      };
      const cleanup = () => {
        window.clearTimeout(timer);
        window.removeEventListener("wheel", cancel);
        window.removeEventListener("touchmove", cancel);
        window.removeEventListener("keydown", cancel);
      };
      let timer = window.setTimeout(tick, 50);
      return cleanup;
    }

    scrollToTop();
  }, [pathname, search]);

  return null;
}
