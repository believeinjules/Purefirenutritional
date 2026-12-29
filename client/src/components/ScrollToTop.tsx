import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useSearch } from "wouter";

/**
 * Client-side route changes (wouter pushState) keep the previous scroll
 * position, so a link clicked near the bottom of a page — typically a footer
 * link — opened the next page part-way down or at its bottom.
 *
 * Meanwhile, native browser scroll restoration (`history.scrollRestoration =
 * "auto"`) restores the saved scrollY immediately on `popstate` into short
 * loading skeletons (such as `/products` while the catalog loads), clamping
 * onto the footer so CSS scroll anchoring pushes the page to the bottom once
 * the catalog renders.
 *
 * Rules:
 * - Forward navigation to another page (pushState, incl. programmatic
 *   navigate) saves the leaving entry's scrollY and starts at the top.
 * - A URL with #hash scrolls to that element when it exists (otherwise starts
 *   at the top and scrolls once it renders, unless the user interacts).
 * - Back/forward (popstate) uses manual per-entry scroll restoration: waits
 *   until the document is tall enough (and corrects layout-shift drift as
 *   async content renders) for up to 2.5s, stopping immediately on user input.
 * - replaceState updates (shop system filter syncing ?system=) preserve the
 *   entry's scroll key and keep the current scroll position.
 * - The first render is left alone so full page loads keep native behavior.
 */

const STATE_KEY = "__pfScrollKey";
const MAX_SAVED_ENTRIES = 200;
const RESTORE_TIMEOUT_MS = 2500;
const POLL_INTERVAL_MS = 50;

type HistoryAction = "push" | "replace" | "pop" | null;

let lastAction: HistoryAction = null;
let patched = false;
let keyCounter = 0;
let currentKey: string | null = null;
let suppressScrollSave = false;
let popGuardTimer: number | null = null;
let activeRestoreCleanup: (() => void) | null = null;
const scrollPositions = new Map<string, number>();

function nextKey(): string {
  keyCounter += 1;
  return `pf-${Date.now()}-${keyCounter}`;
}

function readScrollKey(state: unknown): string | null {
  if (state && typeof state === "object" && !Array.isArray(state)) {
    const val = (state as Record<string, unknown>)[STATE_KEY];
    if (typeof val === "string" && val.length > 0) return val;
  }
  return null;
}

function withScrollKey(state: unknown, key: string): unknown {
  if (state === null || state === undefined) {
    return { [STATE_KEY]: key };
  }
  if (typeof state === "object" && !Array.isArray(state)) {
    return { ...(state as Record<string, unknown>), [STATE_KEY]: key };
  }
  return state;
}

function savePosition(key: string | null, y: number) {
  if (!key) return;
  scrollPositions.delete(key);
  scrollPositions.set(key, y);
  if (scrollPositions.size > MAX_SAVED_ENTRIES) {
    const oldest = scrollPositions.keys().next().value;
    if (oldest !== undefined) scrollPositions.delete(oldest);
  }
}

function clearPopGuard() {
  if (popGuardTimer !== null) {
    window.clearTimeout(popGuardTimer);
    popGuardTimer = null;
  }
}

function cancelActiveRestore() {
  if (activeRestoreCleanup) {
    const cleanup = activeRestoreCleanup;
    activeRestoreCleanup = null;
    cleanup();
  }
}

function trackHistoryActions() {
  if (patched || typeof window === "undefined") return;
  patched = true;

  if ("scrollRestoration" in window.history) {
    window.history.scrollRestoration = "manual";
  }

  const origPushState = window.history.pushState;
  const origReplaceState = window.history.replaceState;

  const ensureCurrentKey = (): string => {
    const existing = readScrollKey(window.history.state);
    if (existing) {
      currentKey = existing;
      return existing;
    }
    const key = currentKey ?? nextKey();
    currentKey = key;
    const nextState = withScrollKey(window.history.state, key);
    if (nextState !== window.history.state) {
      origReplaceState.call(window.history, nextState, "", window.location.href);
    }
    return key;
  };

  const initialKey = ensureCurrentKey();
  savePosition(initialKey, window.scrollY);

  window.history.pushState = function (
    state: unknown,
    unused: string,
    url?: string | URL | null
  ) {
    cancelActiveRestore();
    clearPopGuard();
    suppressScrollSave = false;

    const prevKey = ensureCurrentKey();
    savePosition(prevKey, window.scrollY);

    const key = nextKey();
    currentKey = key;
    lastAction = "push";
    return origPushState.call(this, withScrollKey(state, key), unused, url);
  };

  window.history.replaceState = function (
    state: unknown,
    unused: string,
    url?: string | URL | null
  ) {
    const key = readScrollKey(state) ?? ensureCurrentKey();
    currentKey = key;
    lastAction = "replace";
    return origReplaceState.call(this, withScrollKey(state, key), unused, url);
  };

  window.addEventListener(
    "scroll",
    () => {
      if (suppressScrollSave) return;
      const key = readScrollKey(window.history.state) ?? currentKey;
      if (key) {
        currentKey = key;
        savePosition(key, window.scrollY);
      }
    },
    { passive: true }
  );

  window.addEventListener("popstate", () => {
    cancelActiveRestore();
    clearPopGuard();
    suppressScrollSave = true;
    lastAction = "pop";
    currentKey = readScrollKey(window.history.state);
    // If popstate did not change pathname/search (e.g. hash-only navigation),
    // release the scroll-save guard after a short grace period.
    popGuardTimer = window.setTimeout(() => {
      popGuardTimer = null;
      if (!activeRestoreCleanup) {
        suppressScrollSave = false;
      }
    }, 100);
  });
}

function getMaxScroll(): number {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

function scrollToTop() {
  window.scrollTo(0, 0);
  if (currentKey) {
    savePosition(currentKey, 0);
  }
}

function startScrollRestore(targetY: number): () => void {
  cancelActiveRestore();
  clearPopGuard();
  suppressScrollSave = true;

  let done = false;
  let applied = false;
  let lastScrollHeight = document.documentElement.scrollHeight;
  let timer: number | undefined;
  let rafId: number | undefined;
  let observer: ResizeObserver | null = null;
  const started = performance.now();

  const finish = (applyFallback: boolean) => {
    if (done) return;
    done = true;
    if (timer !== undefined) window.clearTimeout(timer);
    if (rafId !== undefined) window.cancelAnimationFrame(rafId);
    observer?.disconnect();
    window.removeEventListener("wheel", onUserInput);
    window.removeEventListener("touchstart", onUserInput);
    window.removeEventListener("touchmove", onUserInput);
    window.removeEventListener("pointerdown", onUserInput);
    window.removeEventListener("keydown", onUserInput);
    if (activeRestoreCleanup === cancel) activeRestoreCleanup = null;

    if (applyFallback && !applied) {
      const clamped = Math.min(targetY, getMaxScroll());
      window.scrollTo(0, clamped);
    }
    suppressScrollSave = false;
    if (currentKey) {
      savePosition(currentKey, window.scrollY);
    }
  };

  const cancel = () => finish(false);
  const onUserInput = () => finish(false);

  const attempt = (heightChanged: boolean) => {
    if (done) return;
    const sh = document.documentElement.scrollHeight;
    const maxScroll = Math.max(0, sh - window.innerHeight);
    if (sh !== lastScrollHeight) {
      heightChanged = true;
      lastScrollHeight = sh;
    }

    if (maxScroll >= targetY - 2) {
      const dest = Math.min(targetY, maxScroll);
      if (!applied || heightChanged) {
        if (Math.abs(window.scrollY - dest) > 1 || !applied) {
          window.scrollTo(0, dest);
        }
        applied = true;
        if (heightChanged && rafId === undefined && typeof window.requestAnimationFrame === "function") {
          rafId = window.requestAnimationFrame(() => {
            rafId = undefined;
            if (done) return;
            const currentMax = getMaxScroll();
            if (currentMax >= targetY - 2) {
              const rafDest = Math.min(targetY, currentMax);
              if (Math.abs(window.scrollY - rafDest) > 1) {
                window.scrollTo(0, rafDest);
              }
            }
          });
        }
      }
    }
  };

  window.addEventListener("wheel", onUserInput, { passive: true, once: true });
  window.addEventListener("touchstart", onUserInput, { passive: true, once: true });
  window.addEventListener("touchmove", onUserInput, { passive: true, once: true });
  window.addEventListener("pointerdown", onUserInput, { passive: true, once: true });
  window.addEventListener("keydown", onUserInput, { once: true });

  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => attempt(true));
    observer.observe(document.documentElement);
  }

  activeRestoreCleanup = cancel;

  // Immediate attempt on layout commit.
  attempt(false);

  const tick = () => {
    if (done) return;
    attempt(false);
    if (performance.now() - started >= RESTORE_TIMEOUT_MS) {
      finish(true);
      return;
    }
    timer = window.setTimeout(tick, POLL_INTERVAL_MS);
  };
  timer = window.setTimeout(tick, POLL_INTERVAL_MS);

  return cancel;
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

    if (action === "replace") return;

    if (action === "pop") {
      clearPopGuard();
      const key = readScrollKey(window.history.state) ?? currentKey;
      currentKey = key;
      const savedY = key ? scrollPositions.get(key) : undefined;
      if (savedY !== undefined) {
        return startScrollRestore(savedY);
      }
      suppressScrollSave = false;
      return;
    }

    cancelActiveRestore();
    suppressScrollSave = false;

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
