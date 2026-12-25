// @vitest-environment jsdom
import { describe, expect, it, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import PeppyAnswer from "./PeppyAnswer";
import type { PeppyResponse } from "@shared/peppy/types";

const sampleAnswer: PeppyResponse = {
  mode: "fallback",
  summary:
    "Most available research examines the associated peptide in laboratory models rather than this exact oral formulation [1].",
  sections: [],
  research: [
    {
      id: "pmid:34834147",
      kind: "pubmed",
      title: "Peptide Regulation of Gene Expression: A Systematic Review.",
      authors: "Khavinson VK et al.",
      journal: "Molecules",
      year: "2021",
      pmid: "34834147",
      doi: "10.3390/molecules26227053",
      url: "https://pubmed.ncbi.nlm.nih.gov/34834147/",
      studyType: "systematic-review",
      finding: "Summarizes preclinical and mechanistic literature on short regulatory peptides.",
      limitation: "Reviews primarily laboratory and originating-group work; oral human clinical evidence is limited.",
      origin: "curated",
    },
  ],
  followUps: [],
  suggestions: [],
  products: [],
  showDisclaimer: true,
  topics: ["brain"],
};

describe("InlineCitation inside PeppyAnswer", () => {
  afterEach(() => cleanup());

  it("renders subtle clickable [1] inline citation, opens research preview, and hides full bibliography by default", () => {
    render(
      <PeppyAnswer
        answer={sampleAnswer}
        onAsk={() => {}}
        headingId="test-ans"
      />
    );

    // Inline [1] button rendered inside answer text
    const citBtn = screen.getByTestId("inline-citation-1");
    expect(citBtn.textContent).toBe("[1]");

    // Full bibliography hidden by default
    expect(screen.queryByTestId("pepita-sources-list")).toBeNull();
    const toggleBtn = screen.getByTestId("pepita-toggle-sources");
    expect(toggleBtn.textContent).toContain("View 1 cited source");

    // Clicking [1] opens desktop popover + mobile sheet with verified fields
    fireEvent.click(citBtn);
    const popover = screen.getByTestId("inline-citation-popover-1");
    expect(popover.textContent).toContain("Peer-reviewed research");
    expect(popover.textContent).toContain("Evidence scope:");
    expect(popover.textContent).toContain("Related biological or mechanistic research");
    expect(popover.textContent).toContain("Study design:");
    expect(popover.textContent).toContain("Systematic review");
    expect(screen.queryByTestId("pepita-consult-line")).toBeNull();
    expect(screen.queryByTestId("pepita-health-footer")).toBeNull();
    expect(popover.textContent).toContain("Peptide Regulation of Gene Expression");
    expect(popover.textContent).toContain("Khavinson VK et al.");
    expect(popover.textContent).toContain("PubMed 34834147");

    // Expanding cited sources toggle shows the list
    fireEvent.click(toggleBtn);
    expect(screen.getByTestId("pepita-sources-list")).toBeTruthy();
  });
});
