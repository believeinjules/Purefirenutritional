// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PeppyAnswer from "./PeppyAnswer";
import { inline, parseInlineCitations } from "./RichText";
import type { PeppyResponse, PeppySourceCard } from "@shared/peppy/types";
import { citationRelevance, createCitationNumbering, normalizeCitationText } from "@shared/peppy/citations";
import { citationEvidenceLine, originalStudyUrl, shortCitationByline } from "./InlineCitation";
import { shortAnswer } from "@/lib/pepitaPreview";

const gene: PeppySourceCard = {
  id: "pmid:34834147",
  kind: "pubmed",
  title: "Peptide Regulation of Gene Expression: A Systematic Review.",
  authors: "Khavinson VK, Popovich IG, Linkova NS, et al.",
  journal: "Molecules (Basel, Switzerland)",
  year: "2021",
  pmid: "34834147",
  url: "https://pubmed.ncbi.nlm.nih.gov/34834147/",
  fullTextUrl: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8619776/",
  studyType: "systematic-review",
  finding: "Summarises cell, animal and some human work proposing that 2–7 amino-acid peptides enter cell nuclei and influence gene expression.",
  limitation: "Written by the Khavinson group about its own field; mostly mechanistic evidence, not clinical outcomes.",
  origin: "curated",
};

const neurons: PeppySourceCard = {
  id: "pmid:39518916",
  kind: "pubmed",
  title: "Short Peptides Protect Fibroblast-Derived Induced Neurons from Age-Related Changes.",
  authors: "Kraskovskaya N, Linkova N, Sakhenberg E, et al.",
  journal: "International journal of molecular sciences",
  year: "2024",
  pmid: "39518916",
  url: "https://pubmed.ncbi.nlm.nih.gov/39518916/",
  studyType: "in-vitro",
  finding: "EDR, KED and AEDG peptides reduced age-related changes in neurons made from older donors' skin cells.",
  limitation: "Cell-model study; no human cognitive outcome.",
  origin: "curated",
};

const oxidative: PeppySourceCard = {
  id: "pmid:21978084",
  kind: "pubmed",
  title: "Pinealon increases cell viability by suppression of free radical levels and activating proliferative processes.",
  authors: "Khavinson V, Ribakova Y, Kulebiakin K, et al.",
  journal: "Rejuvenation research",
  year: "2011",
  pmid: "21978084",
  url: "https://pubmed.ncbi.nlm.nih.gov/21978084/",
  studyType: "in-vitro",
  finding: "Pinealon limited oxidative stress and cell death in several cell types.",
  limitation: "Cell-culture study only.",
  origin: "curated",
};

const sampleAnswer: PeppyResponse = {
  mode: "llm",
  level: "show",
  summary:
    "EDR reduced age-related changes in neurons in a cell study [2]. Short peptides are proposed to enter cell nuclei and influence gene expression [1]. KED was also studied in the same neuronal aging model [2].",
  sections: [],
  research: [gene, neurons],
  followUps: [],
  suggestions: [],
  products: [],
  showDisclaimer: true,
  topics: ["brain"],
};

const cites = (text: string, sources: PeppySourceCard[], autoCite = false) =>
  parseInlineCitations(text, sources, { numbering: createCitationNumbering(), autoCite }).flatMap(s =>
    s.type === "citation" ? [s] : []
  );

const rendered = (text: string, sources: PeppySourceCard[]) =>
  parseInlineCitations(text, sources)
    .map(s => (s.type === "text" ? s.text : `[${s.number}]`))
    .join("");

describe("Claim-specific research citations", () => {
  afterEach(() => cleanup());

  it("places numbered citations after each statement and reuses a study's number", () => {
    render(<PeppyAnswer answer={sampleAnswer} onAsk={() => {}} headingId="test-ans" />);
    const ansText = screen.getByTestId("pepita-answer-text");
    expect(ansText.textContent).toContain("in a cell study. [1]");
    expect(ansText.textContent).toContain("influence gene expression. [2]");
    expect(ansText.textContent).toContain("neuronal aging model. [1]");

    const links = Array.from(ansText.querySelectorAll("button[data-citation-number]"));
    expect(links.map(l => l.getAttribute("data-source-id"))).toEqual([neurons.id, gene.id, neurons.id]);

    fireEvent.click(links[1]);
    const card = screen.getByTestId(/^inline-citation-card-2-/);
    expect(card.querySelectorAll("h4")).toHaveLength(1);
    expect(card.textContent).not.toContain("Supporting Research");
    expect(card.textContent).toContain(gene.title);
    expect(card.textContent).toContain("Khavinson et al. · 2021");
    expect(card.textContent).not.toContain("Finding:");
    expect(card.textContent).not.toContain("Relevance:");
    expect(card.textContent).not.toContain("the point made in the cited statement");
    expect(card.textContent).toContain(gene.finding);
    expect(card.textContent).toContain("Systematic review");
    expect(card.textContent).toContain("View original study");
    expect(card.textContent).not.toContain("Read study");
    expect(card.textContent).not.toContain("Full text / PDF");
    const studyLink = card.querySelector("a");
    expect(studyLink?.getAttribute("href")).toBe(gene.url);
    expect(card.querySelectorAll("svg")).toHaveLength(1);
    expect(card.style.backgroundColor).toBe("rgb(255, 253, 249)");
    expect(screen.queryByTestId("pepita-consult-line")).toBeNull();

    fireEvent.click(screen.getByTestId("pepita-toggle-sources"));
    const listed = screen.getAllByTestId("pepita-citation");
    expect(listed[0].getAttribute("aria-label")).toContain(neurons.title);
  });

  it("links the verified original study page rather than a PDF", () => {
    render(<PeppyAnswer answer={sampleAnswer} onAsk={() => {}} headingId="test-links" />);
    fireEvent.click(screen.getAllByTestId(/^inline-citation-link-1-/)[0]);
    const card = screen.getByTestId(/^inline-citation-card-1-/);
    expect(card.textContent).toContain("View original study");
    expect(card.querySelector("a")?.getAttribute("href")).toBe(neurons.url);
    expect(card.textContent).toContain("Kraskovskaya et al. · 2024");
    expect(card.textContent).toContain("Cell-culture study");
    expect(card.textContent).toContain("No human cognitive outcome");
  });

  it("shortens author lines and handles missing authors", () => {
    expect(shortCitationByline(neurons)).toBe("Kraskovskaya et al. · 2024");
    expect(shortCitationByline({ authors: "Anisimov VN, Khavinson VKh", year: "2010" })).toBe("Anisimov and Khavinson · 2010");
    expect(shortCitationByline({ authors: "Khavinson VKh", year: "2002" })).toBe("Khavinson · 2002");
    expect(shortCitationByline({ journal: "JAMA", year: "2013" })).toBe("JAMA · 2013");
    expect(shortCitationByline({ journal: "NCCIH (NIH)" })).toBe("NCCIH (NIH)");
    expect(shortCitationByline({ authors: "Сhervyakova NA, Linkova NS, et al.", year: "2014" })).toBe("Chervyakova et al. · 2014");
    expect(originalStudyUrl({ url: "https://example.com/paper.pdf", pmid: "39518916" })).toBe("https://pubmed.ncbi.nlm.nih.gov/39518916/");
    expect(citationEvidenceLine(neurons)).toContain("No human cognitive outcome");
  });

  it("dismisses the popover via close button, outside click, and Escape without closing parent dialogs", () => {
    const parentEscHandler = vi.fn();
    window.addEventListener("keydown", parentEscHandler);
    try {
      render(
        <div>
          <div data-testid="outside-area">Outside</div>
          <PeppyAnswer answer={sampleAnswer} onAsk={() => {}} headingId="test-dismiss" />
        </div>
      );
      const linkBtn = screen.getAllByTestId(/^inline-citation-link-/)[0];
      const card = () => screen.queryByTestId(/^inline-citation-card-/);

      fireEvent.click(linkBtn);
      expect(card()).toBeTruthy();
      fireEvent.click(screen.getAllByRole("button", { name: "Close supporting research" })[0]);
      expect(card()).toBeNull();
      expect(document.activeElement).toBe(linkBtn);

      fireEvent.click(linkBtn);
      expect(card()).toBeTruthy();
      fireEvent.mouseDown(screen.getByTestId("outside-area"));
      expect(card()).toBeNull();

      fireEvent.click(linkBtn);
      expect(card()).toBeTruthy();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(card()).toBeNull();
      expect(parentEscHandler).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", parentEscHandler);
    }
  });

  it("reduces legacy grouped citations to the single most relevant study", () => {
    const legacy = "Researchers found that [[Pinealon limited oxidative stress|1,2,3]] in cell cultures.";
    const out = cites(legacy, [gene, neurons, oxidative]);
    expect(out.map(c => c.source.id)).toEqual([oxidative.id]);
    expect(rendered(legacy, [gene, neurons, oxidative])).toBe(
      "Researchers found that Pinealon limited oxidative stress in cell cultures. [1]"
    );
    expect(cites("Pinealon limited oxidative stress in cell cultures [1][3].", [gene, neurons, oxidative]).map(c => c.source.id)).toEqual([oxidative.id]);
  });

  it("splits a grouped citation across the separate statements it supports", () => {
    const text =
      "Researchers found EDR reduced age-related changes in neurons. In cell cultures Pinealon limited oxidative stress [1, 2].";
    const out = cites(text, [neurons, oxidative]);
    expect(out.map(c => [c.number, c.source.id])).toEqual([
      [1, neurons.id],
      [2, oxidative.id],
    ]);
  });

  it("drops citations that do not support the statement or are unverified", () => {
    expect(cites("Pinealon comes in 60 capsules and costs $72 [1].", [gene])).toEqual([]);
    expect(cites("There are no published human trials of this product [1].", [neurons])).toEqual([]);
    expect(cites("Pinealon improved memory in people [1].", [oxidative])).toEqual([]);
    expect(cites("Pinealon limited oxidative stress in cell cultures [4].", [oxidative])).toEqual([]);
    const fake = { ...oxidative, id: "demo:1", url: "https://example.com/study" };
    expect(cites("Pinealon limited oxidative stress in cell cultures [1].", [fake])).toEqual([]);
  });

  it("auto-cites only directly supported statements in answers without markers", () => {
    const text =
      "Pinealon is a synthesized brain peptide complex (AC-5). Researchers found Pinealon limited oxidative stress in cell cultures. The body's master clock reads light through the eyes.";
    const out = cites(text, [gene, oxidative], true);
    expect(out.map(c => c.source.id)).toEqual([oxidative.id]);
  });

  it("writes relevance for the specific statement", () => {
    const a = citationRelevance("EDR reduced age-related changes in neurons.", neurons).relevance;
    const b = citationRelevance("KED was studied in neurons derived from fibroblasts.", neurons).relevance;
    expect(a).toContain("EDR");
    expect(b).toContain("KED");
    expect(a).not.toBe(b);
  });

  it("keeps a numbered citation on the same line as the word before it", () => {
    const nodes = inline(
      "In laboratory research, EDR has shown protective effects against age-related changes in neurons. [1]",
      null,
      [neurons],
      { numbering: createCitationNumbering() }
    );
    const { container } = render(<p>{nodes}</p>);
    const text = container.textContent ?? "";
    expect(container.querySelectorAll("button[data-citation-number]")).toHaveLength(1);
    expect(text).toContain("neurons. [1]");
    const keep = container.querySelector("[data-citation-keep]");
    expect(keep?.textContent).toBe("neurons. [1]");
    expect(keep?.className).toContain("inline-block");
  });

  it("keeps a citation written after the full stop with its own statement", () => {
    const text = "Pinealon limited oxidative stress in cell cultures. [1] Next sentence.";
    expect(shortAnswer(text, 1, true)).toBe("Pinealon limited oxidative stress in cell cultures [1].");
    expect(normalizeCitationText(text, [oxidative])).toBe("Pinealon limited oxidative stress in cell cultures [1]. Next sentence.");
  });
});
