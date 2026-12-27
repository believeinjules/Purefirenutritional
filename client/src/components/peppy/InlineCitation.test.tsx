// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PeppyAnswer from "./PeppyAnswer";
import { parseInlineCitations } from "./RichText";
import type { PeppyResponse, PeppySourceCard } from "@shared/peppy/types";

const source1: PeppySourceCard = {
  id: "pmid:34834147",
  kind: "pubmed",
  title: "Peptide Regulation of Gene Expression: A Systematic Review.",
  authors: "Khavinson VK et al.",
  journal: "Molecules",
  year: "2021",
  pmid: "34834147",
  doi: "10.3390/molecules26227053",
  url: "https://pubmed.ncbi.nlm.nih.gov/34834147/",
  fullTextUrl: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8619776/",
  studyType: "systematic-review",
  finding: "Summarizes preclinical and mechanistic literature on short regulatory peptides.",
  limitation: "Reviews primarily laboratory and originating-group work; oral human clinical evidence is limited.",
  origin: "curated",
};

const source2: PeppySourceCard = {
  id: "pmid:33396470",
  kind: "pubmed",
  title: "EDR Peptide: Possible Mechanism of Gene Expression and Protein Synthesis Regulation Involved in the Pathogenesis of Alzheimer's Disease.",
  authors: "Khavinson V et al.",
  journal: "Molecules",
  year: "2020",
  pmid: "33396470",
  doi: "10.3390/molecules26010159",
  url: "https://pubmed.ncbi.nlm.nih.gov/33396470/",
  fullTextUrl: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7795577/",
  studyType: "review",
  finding: "Discusses proposed mechanisms by which the EDR tripeptide modulates gene expression and neuronal protein synthesis in laboratory models.",
  limitation: "Mechanistic and preclinical literature; does not establish oral human clinical outcomes.",
  origin: "curated",
};

const sampleAnswer: PeppyResponse = {
  mode: "llm",
  level: "show",
  summary:
    "Experimental research explores [[peptide-mediated regulation of gene expression|1,2]], offering mechanistic rationale alongside tissue-extract literature.",
  sections: [],
  research: [source1, source2],
  followUps: [],
  suggestions: [],
  products: [],
  showDisclaimer: true,
  topics: ["brain"],
};

describe("Science-first SUPPORTING RESEARCH inline hyperlinks", () => {
  afterEach(() => cleanup());

  it("renders editorial burgundy inline hyperlink with zero [1] numbers and science-first SUPPORTING RESEARCH card", () => {
    render(
      <PeppyAnswer
        answer={sampleAnswer}
        onAsk={() => {}}
        headingId="test-ans"
      />
    );

    const ansText = screen.getByTestId("pepita-answer-text");
    expect(ansText.textContent).not.toMatch(/\[\d+\]/);

    const linkBtn = screen.getByTestId("inline-citation-link-1");
    expect(linkBtn.textContent).toBe("peptide-mediated regulation of gene expression");

    // Full bibliography hidden by default
    expect(screen.queryByTestId("pepita-sources-list")).toBeNull();
    const toggleBtn = screen.getByTestId("pepita-toggle-sources");
    expect(toggleBtn.textContent).toContain("View 2 cited sources");

    // Clicking opens science-first SUPPORTING RESEARCH card with BOTH real NCBI studies
    fireEvent.click(linkBtn);
    const card = screen.getByTestId("inline-citation-card-1");
    expect(card.textContent).toContain("Supporting Research (2)");
    expect(card.textContent).toContain("Peptide Regulation of Gene Expression: A Systematic Review.");
    expect(card.textContent).toContain("EDR Peptide: Possible Mechanism of Gene Expression");
    expect(card.textContent).toContain("Why it matters");
    expect(card.textContent).toContain("Research scope:");
    expect(card.textContent).toContain("Read study");
    expect(card.textContent).toContain("Full text / PDF");
    expect(card.style.backgroundColor).toBe("rgb(255, 253, 249)");
    expect(card.style.width).toContain("444px");
    expect(screen.queryByTestId("pepita-consult-line")).toBeNull();
    expect(screen.queryByTestId("pepita-health-footer")).toBeNull();

    // Expanding cited sources toggle shows the list
    fireEvent.click(toggleBtn);
    expect(screen.getByTestId("pepita-sources-list")).toBeTruthy();
  });

  it("dismisses desktop popover via close button, outside click, and Escape without closing parent dialogs", () => {
    const parentEscHandler = vi.fn();
    window.addEventListener("keydown", parentEscHandler);

    try {
      render(
        <div>
          <div data-testid="outside-area">Outside</div>
          <PeppyAnswer answer={sampleAnswer} onAsk={() => {}} headingId="test-dismiss" />
        </div>
      );

      const linkBtn = screen.getByTestId("inline-citation-link-1");

      // 1. Dismiss via close button
      fireEvent.click(linkBtn);
      expect(screen.getByTestId("inline-citation-card-1")).toBeTruthy();
      const closeButtons = screen.getAllByRole("button", { name: "Close supporting research" });
      fireEvent.click(closeButtons[0]);
      expect(screen.queryByTestId("inline-citation-card-1")).toBeNull();

      // 2. Dismiss via clicking outside
      fireEvent.click(linkBtn);
      expect(screen.getByTestId("inline-citation-card-1")).toBeTruthy();
      fireEvent.mouseDown(screen.getByTestId("outside-area"));
      expect(screen.queryByTestId("inline-citation-card-1")).toBeNull();

      // 3. Dismiss via Escape without propagating to parent dialog's bubble-phase Escape listener
      fireEvent.click(linkBtn);
      expect(screen.getByTestId("inline-citation-card-1")).toBeTruthy();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByTestId("inline-citation-card-1")).toBeNull();
      expect(parentEscHandler).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", parentEscHandler);
    }
  });

  it("defensively converts legacy [1][2] markers into contextual phrase links with zero visible bracketed numbers", () => {
    const segs = parseInlineCitations(
      "Research examines short regulatory peptides in laboratory models [1][2].",
      [source1, source2]
    );
    const renderedText = segs.map(s => (s.type === "text" ? s.text : s.phrase)).join("");
    expect(renderedText).not.toMatch(/\[\d/);
    const citSeg = segs.find(s => s.type === "citation");
    expect(citSeg).toBeTruthy();
    if (citSeg && citSeg.type === "citation") {
      expect(citSeg.sources.map(s => s.id)).toEqual(["pmid:34834147", "pmid:33396470"]);
    }
  });
});
