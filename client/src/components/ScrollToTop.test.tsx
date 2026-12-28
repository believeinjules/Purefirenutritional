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
      <div id="reviews" />
    </>
  );
}

let scrollTo: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  scrollTo = vi.fn();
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
  it("does not scroll on the initial render", () => {
    render(<Harness />);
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

  it("keeps the position when the shop filter replaces the query string", () => {
    const { getByText } = render(<Harness />);
    click(getByText("Replace filter"));
    expect(window.location.search).toBe("?system=brain");
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("leaves back/forward navigation to the browser", () => {
    const { getByText } = render(<Harness />);
    click(getByText("About"));
    scrollTo.mockClear();
    act(() => {
      window.history.replaceState(null, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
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
