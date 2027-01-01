import { useEffect, useState } from "react";
import { Link } from "wouter";
import { zhenolutenDocuments } from "@/data/zhenolutenDocuments";

type Doc = {
  id: string;
  title: string;
  label: string;
  image: string;
  translation: string;
};

function Line({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*.*?\*\*)/g).map((part, i) =>
        part.startsWith("**") && part.endsWith("**")
          ? <strong key={i} className="font-medium text-stone-900">{part.slice(2, -2)}</strong>
          : <span key={i}>{part}</span>
      )}
    </>
  );
}

export function DocumentPair({ doc, note }: { doc: Doc; note?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-12" data-document-id={doc.id}>
      <p className="text-[11px] uppercase tracking-[0.22em] text-stone-500">{doc.label}</p>
      <h4 className="mt-3 font-serif text-3xl font-normal tracking-tight">{doc.title}</h4>
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 items-start">
        <figure>
          <figcaption className="text-[11px] font-medium uppercase tracking-[0.22em] text-stone-500 mb-3">
            Original document
          </figcaption>
          <button type="button" onClick={() => setOpen(true)} className="block w-full text-left group">
            <img
              src={doc.image}
              alt={"Original document: " + doc.title}
              loading="lazy"
              className="w-full h-auto border border-stone-200 bg-white shadow-sm"
            />
            <span className="mt-3 inline-block text-xs tracking-[0.16em] uppercase text-stone-500 group-hover:text-stone-900">
              Tap to inspect full size
            </span>
          </button>
        </figure>
        <article className="bg-white p-5 md:p-6">
          <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-stone-500">English Translation</p>
          <p className="mt-3 text-sm leading-relaxed text-stone-600 border border-stone-200 bg-stone-50 px-4 py-3">
            Translation provided for convenience. The original-language document shown alongside it is the source document.
          </p>
          <div className="mt-8 space-y-4 text-[15px] leading-relaxed text-stone-800">
            {doc.translation.split("\n\n").map((para, i) => (
              <p key={i}>
                {para.split("\n").map((line, j) => (
                  <span key={j}>
                    {j > 0 && <br />}
                    <Line text={line} />
                  </span>
                ))}
              </p>
            ))}
          </div>
          {note && <p className="mt-6 border-t border-stone-200 pt-4 text-sm leading-relaxed text-stone-500">{note}</p>}
        </article>
      </div>
      {open && (
        <div
          className="fixed inset-0 z-[80] bg-stone-950/80 overflow-auto"
          role="dialog"
          aria-modal="true"
          aria-label={"Original document: " + doc.title}
          onClick={() => setOpen(false)}
        >
          <div className="min-h-full flex flex-col items-center p-4 md:p-10">
            <button
              type="button"
              className="mb-4 text-xs uppercase tracking-[0.2em] text-white/80 hover:text-white"
              onClick={() => setOpen(false)}
            >
              Close
            </button>
            <img
              src={doc.image}
              alt={"Full-size original document: " + doc.title}
              className="bg-white max-w-none w-[min(1191px,140vw)] h-auto"
              onClick={(event) => event.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function ZhenolutenAuthenticity() {
  useEffect(() => {
    if (window.location.hash === "#zhenoluten") {
      const timer = window.setTimeout(() => {
        document.getElementById("zhenoluten")?.scrollIntoView();
      }, 100);
      return () => window.clearTimeout(timer);
    }
  }, []);

  return (
    <section id="zhenoluten" className="mt-20 border-t border-stone-200 pt-12 scroll-mt-28">
      <p className="text-[11px] uppercase tracking-[0.22em] text-stone-500">Regulatory registration</p>
      <h2 className="mt-3 font-serif text-4xl font-normal tracking-tight">Zhenoluten</h2>
      <p className="mt-3 text-sm text-stone-500">
        September 16, 2025<span className="mx-2">·</span>
        <span className="break-all">RU.77.99.88.003.R.002508.09.25</span>
      </p>
      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-stone-600">
        This is a Russian/EAEU supplement registration. It is not FDA approval and does not establish the effectiveness of the product.
      </p>
      <Link
        href="/products/zhenoluten"
        className="mt-6 inline-block text-xs uppercase tracking-[0.16em] text-stone-700 border-b border-stone-300 pb-1"
      >
        View product
      </Link>

      <DocumentPair
        doc={zhenolutenDocuments[0]}
        note="The first manufacturer's building number appears to read “korpus B” on the image; the Rospotrebnadzor register lists “korpus 5”. The last digit of the accreditation number is unclear on the image; the register lists RA.RU.710003."
      />
      <DocumentPair doc={zhenolutenDocuments[1]} />

      <div className="mt-20 border-t border-stone-200 pt-12" data-testid="zhenoluten-patent-documentation">
        <p className="text-[11px] uppercase tracking-[0.22em] text-stone-500">Patent documentation</p>
        <h3 className="mt-3 font-serif text-3xl font-normal tracking-tight">Separate patent documents</h3>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-stone-600">
          Patent No. 2290936 and its assignment annex do not name Zhenoluten. They do not establish that this patent covers Zhenoluten, and they do not prove that any product is effective.
        </p>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-stone-600">
          According to the patent document, its term ended on 31 January 2026. Its current status in the official Russian patent register has not been confirmed.
        </p>
        <DocumentPair doc={zhenolutenDocuments[2]} />
        <DocumentPair doc={zhenolutenDocuments[3]} />
      </div>
    </section>
  );
}
