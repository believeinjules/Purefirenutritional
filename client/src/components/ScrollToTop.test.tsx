// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { Link, useLocation } from "wouter";
import ScrollToTop from "./ScrollToTop";

function Harness() {
  const [, navigate] = useLocation();
  return (
    <>
      <ScrollToTop />
      <Link href="/about">About</Link>
      <Link href="/products/bonomarlot#reviews">Reviews</Link>
      <button onClick={() => navigate("/products?system=brain", { replace: true })}>Replace filter</button>
      <button onClick={() => navigate("/learn?category=science")}>Push category</button>
      <button onClick={() => navigate("/products/cerluten")}>Open product</button>
      <div id="reviews" />
    </>
  );
}

let scrollTo: ReturnType<typeof vi.fn>;
let mockScrollY = 0;
let mockScrollHeight = 10000;
let mockInnerHeight = 900;

function setLayout({
  scrollY,
  scrollHeight,
  innerHeight,
}: {
  scrollY?: number;
  scrollHeight?: number;
  innerHeight?: number;
}) {
  if (scrollY !== undefined) mockScrollY = scrollY;
  if (scrollHeight !== undefined) mockScrollHeight = scrollHeight;
  if (innerHeight !== undefined) mockInnerHeight = innerHeight;
}

beforeEach(() => {
  mockScrollY = 0;
  mockScrollHeight = 10000;
  mockInnerHeight = 900;

  Object.defineProperty(window, "scrollY", {
    configurable: true,
    get: () => mockScrollY,
  });
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    get: () => mockInnerHeight,
  });
  Object.defineProperty(document.documentElement, "scrollHeight", {
    configurable: true,
    get: () => mockScrollHeight,
  });

  if (!("scrollRestoration" in window.history)) {
    Object.defineProperty(window.history, "scrollRestoration", {
      configurable: true,
      writable: true,
      value: "auto",
    });
  }
  window.history.replaceState(null, "", "/");
  scrollTo = vi.fn((_x: number, y?: number) => {
    if (typeof y === "number") mockScrollY = y;
  });
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const click = (el: Element) =>
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });

describe("ScrollToTop", () => {
  it("sets history.scrollRestoration to manual and does not scroll on initial render", () => {
    render(<Harness />);
    expect(window.history.scrollRestoration).toBe("manual");
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("scrolls to the top after clicking an internal link", () => {
    const { getByText } = render(<Harness />);
    click(getByText("About"));
    expect(window.location.pathname).toBe("/about");
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("scrolls to the top on programmatic navigation", () => {
    const { getByText } = render(<Harness />);
    click(getByText("Push category"));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("preserves caller history.state fields when attaching scroll keys", () => {
    render(<Harness />);
    act(() => {
      window.history.pushState({ from: "catalog", count: 3 }, "", "/about");
    });
    expect(window.history.state).toMatchObject({ from: "catalog", count: 3 });
    expect(typeof window.history.state.__pfScrollKey).toBe("string");
  });

  it("keeps the position when the shop filter replaces the query string and restores it on back", () => {
    const { getByText } = render(<Harness />);
    setLayout({ scrollY: 1800, scrollHeight: 8000 });
    click(getByText("Replace filter"));
    expect(window.location.search).toBe("?system=brain");
    expect(scrollTo).not.toHaveBeenCalled();

    const filteredState = window.history.state;
    click(getByText("Open product"));
    expect(window.location.pathname).toBe("/products/cerluten");
    expect(scrollTo).toHaveBeenCalledWith(0, 0);

    scrollTo.mockClear();
    act(() => {
      window.history.replaceState(filteredState, "", "/products?system=brain");
      window.dispatchEvent(new PopStateEvent("popstate", { state: filteredState }));
    });
    expect(scrollTo).toHaveBeenCalledWith(0, 1800);
  });

  it("restores saved scroll position on back navigation once async content is tall enough", () => {
    vi.useFakeTimers();
    const { getByText } = render(<Harness />);

    // Scroll to 3000 on the first page and capture its state before pushing.
    setLayout({ scrollY: 3000, scrollHeight: 9800 });
    const originState = window.history.state;

    click(getByText("Open product"));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockClear();

    // Simulate returning to a short loading skeleton (desktop: 2250px, maxScroll 1350 < 3000).
    setLayout({ scrollY: 0, scrollHeight: 2250, innerHeight: 900 });
    act(() => {
      window.history.replaceState(originState, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate", { state: originState }));
    });
    // Should wait rather than clamping onto the loading footer.
    expect(scrollTo).not.toHaveBeenCalled();

    // Async catalog finishes loading and expands the document.
    setLayout({ scrollHeight: 9800 });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(scrollTo).toHaveBeenCalledWith(0, 3000);
  });

  it("corrects scroll-anchoring drift when async content grows after an initial restore", () => {
    vi.useFakeTimers();
    const { getByText } = render(<Harness />);

    setLayout({ scrollY: 3000, scrollHeight: 20600, innerHeight: 844 });
    const originState = window.history.state;

    click(getByText("Open product"));
    scrollTo.mockClear();

    // Mobile loading skeleton is already tall enough for 3000 (4156 - 844 = 3312 >= 3000).
    setLayout({ scrollY: 0, scrollHeight: 4156, innerHeight: 844 });
    act(() => {
      window.history.replaceState(originState, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate", { state: originState }));
    });
    expect(scrollTo).toHaveBeenCalledWith(0, 3000);

    // Catalog resolves and scroll anchoring pushes scrollY near the bottom (19540).
    scrollTo.mockClear();
    setLayout({ scrollY: 19540, scrollHeight: 20696 });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(scrollTo).toHaveBeenCalledWith(0, 3000);
  });

  it("stops restoring immediately if the user scrolls or presses a key", () => {
    vi.useFakeTimers();
    const { getByText } = render(<Harness />);

    setLayout({ scrollY: 3000, scrollHeight: 9800 });
    const originState = window.history.state;

    click(getByText("Open product"));
    scrollTo.mockClear();

    // Short loading state so restore is waiting.
    setLayout({ scrollY: 0, scrollHeight: 2250, innerHeight: 900 });
    act(() => {
      window.history.replaceState(originState, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate", { state: originState }));
    });
    expect(scrollTo).not.toHaveBeenCalled();

    // User scrolls manually before content finishes loading.
    act(() => {
      window.dispatchEvent(new Event("wheel"));
    });

    // Content finishes loading later: restore must NOT fight the user.
    setLayout({ scrollHeight: 9800 });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("scrolls to the hash target instead of the top", () => {
    const { getByText } = render(<Harness />);
    click(getByText("Reviews"));
    expect(window.location.hash).toBe("#reviews");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("starts at the top and scrolls to a hash target that renders later", () => {
    vi.useFakeTimers();
    const { getByText } = render(<Harness />);
    document.getElementById("reviews")!.removeAttribute("id");
    click(getByText("Reviews"));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    const late = document.createElement("section");
    late.id = "reviews";
    document.body.appendChild(late);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    late.remove();
  });
});
