import { useEffect } from "react";
import { Link } from "wouter";
import { bioregulatorDocuments } from "@/data/bioregulatorDocuments";
import { DocumentPair } from "./ZhenolutenAuthenticity";

export default function BioregulatorAuthenticity({ filter }: { filter: string }) {
  const items = bioregulatorDocuments.filter(item =>
    filter === "All Documentation" ||
    (filter === "Revilab" ? item.group === "Revilab ML" : filter === "Other" && item.group !== "Revilab ML")
  );

  useEffect(() => {
    let timer: number | undefined;
    const scroll = () => {
      const id = window.location.hash.slice(1);
      if (bioregulatorDocuments.some(item => item.productId === id)) {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => document.getElementById(id)?.scrollIntoView(), 100);
      }
    };
    scroll();
    window.addEventListener("hashchange", scroll);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", scroll);
    };
  }, [filter]);

  if (!items.length) return null;
  return (
    <div data-testid="bioregulator-authenticity">
      <nav aria-label="More product registration certificates" className="mt-20 border-t border-stone-200 pt-12">
        <h2 className="font-serif text-3xl font-normal tracking-tight">
          {filter === "Revilab" ? "Revilab ML registration certificates" : filter === "Other" ? "Cytomax and Cytogen registration certificates" : "Revilab ML, Cytomax and Cytogen registration certificates"}
        </h2>
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-3 text-sm">
          {items.map(item => (
            <li key={item.productId}>
              <a href={"#" + item.productId} className="underline underline-offset-2">{item.name}</a>
            </li>
          ))}
        </ul>
      </nav>
      {items.map(item => (
        <section key={item.productId} id={item.productId} className="mt-20 border-t border-stone-200 pt-12 scroll-mt-28">
          <p className="text-[11px] uppercase tracking-[0.22em] text-stone-500">Regulatory registration</p>
          <h2 className="mt-3 font-serif text-4xl font-normal tracking-tight">{item.name}</h2>
          <p className="mt-3 text-sm text-stone-500">
            {item.date}<span className="mx-2">·</span>
            <span className="break-all">{item.number}</span>
          </p>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-stone-600">
            This is a Russian/EAEU supplement registration. It is not FDA approval and does not establish the effectiveness of the product.
          </p>
          <Link
            href={"/products/" + item.productId}
            className="mt-6 inline-block text-xs uppercase tracking-[0.16em] text-stone-700 border-b border-stone-300 pb-1"
          >
            View product
          </Link>
          {item.documents.map(doc => <DocumentPair key={doc.id} doc={doc} />)}
        </section>
      ))}
    </div>
  );
}
