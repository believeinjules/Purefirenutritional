// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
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
  studyType: "systematic-review",
  finding: "Summarizes preclinical and mechanistic literature on short regulatory peptides.",
  limitation: "Reviews primarily laboratory and originating-group work; oral human clinical evidence is limited.",
  origin: "curated",
};

const source2: PeppySourceCard = {
  id: "pmid:39518916",
  kind: "pubmed",
  title: "Short Peptide EDR in Experimental Neuroprotection Models.",
  authors: "Linkova NS et al.",
  journal: "Biomedicines",
  year: "2024",
  pmid: "39518916",
  url: "https://pubmed.ncbi.nlm.nih.gov/39518916/",
  studyType: "animal",
  finding: "Examines EDR tripeptide signaling in neuronal oxidative-stress models.",
  limitation: "Preclinical laboratory models; does not establish oral human clinical outcomes.",
  origin: "curated",
};

const sampleAnswer: PeppyResponse = {
  mode: "llm",
  level: "show",
  summary:
    "Experimental research explores how short peptides interact with [[cellular gene-expression and neuroprotective pathways|1,2]], providing mechanistic context alongside tissue-extract literature.",
  sections: [],
  research: [source1, source2],
  followUps: [],
  suggestions: [],
  products: [],
  showDisclaimer: true,
  topics: ["brain"],
};

describe("Universal contextual inline scientific hyperlinks", () => {
  afterEach(() => cleanup());

  it("renders editorial burgundy inline hyperlink with zero visible [1] numbers, supports multi-study cards, and keeps bibliography collapsed by default", () => {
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
    expect(linkBtn.textContent).toBe("cellular gene-expression and neuroprotective pathways");

    // Full bibliography hidden by default
    expect(screen.queryByTestId("pepita-sources-list")).toBeNull();
    const toggleBtn = screen.getByTestId("pepita-toggle-sources");
    expect(toggleBtn.textContent).toContain("View 2 cited sources");

    // Clicking opens persistent card with BOTH supporting studies
    fireEvent.click(linkBtn);
    const card = screen.getByTestId("inline-citation-card-1");
    expect(card.textContent).toContain("2 supporting references");
    expect(card.textContent).toContain("Related biological or mechanistic research");
    expect(card.textContent).toContain("Exact peptide research");
    expect(card.textContent).toContain("PubMed 34834147");
    expect(card.textContent).toContain("PubMed 39518916");
    expect(screen.queryByTestId("pepita-consult-line")).toBeNull();
    expect(screen.queryByTestId("pepita-health-footer")).toBeNull();

    // Expanding cited sources toggle shows the list
    fireEvent.click(toggleBtn);
    expect(screen.getByTestId("pepita-sources-list")).toBeTruthy();
  });

  it("defensively converts legacy [1] and [1,2] markers into contextual phrase links with zero visible bracketed numbers", () => {
    const segs = parseInlineCitations(
      "Research examines short regulatory peptides in laboratory models [1][2].",
      [source1, source2]
    );
    const renderedText = segs.map(s => (s.type === "text" ? s.text : s.phrase)).join("");
    expect(renderedText).not.toMatch(/\[\d/);
    const citSeg = segs.find(s => s.type === "citation");
    expect(citSeg).toBeTruthy();
    if (citSeg && citSeg.type === "citation") {
      expect(citSeg.sources.map(s => s.id)).toEqual(["pmid:34834147", "pmid:39518916"]);
    }
  });
});
