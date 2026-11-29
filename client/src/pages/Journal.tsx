import KineticHeading from "@/components/kinetic/KineticHeading";
import { useKineticReveal } from "@/components/kinetic/useKineticReveal";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { ChevronDown } from "lucide-react";
import PageSeo from "@/components/seo/PageSeo";
import { JOURNAL_TITLE, JOURNAL_DESCRIPTION } from "@/lib/seo/publicHeads";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { responsiveImage, fetchPriority } from "@/lib/responsiveImage";
import {
  JOURNAL_ARTICLES,
  JOURNAL_CATEGORIES,
  JOURNAL_TAGS,
  type JournalCategory,
  type JournalTag,
  type LearnArticle,
} from "@/content/learnArticles";
import {
  categoryLabel,
  isCategory,
  isTag,
  pinnedArticles,
  startHereArticles,
} from "@/content/journalListing";

export { JOURNAL_TITLE, JOURNAL_DESCRIPTION };

const formatDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

const chipBase = "inline-block rounded-full border px-3 py-1 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400";
const chip = (active: boolean) =>
  `${chipBase} ${active ? "border-orange-500 bg-orange-50 text-orange-700" : "border-gray-200 text-gray-600 hover:border-orange-300 hover:text-orange-600"}`;
const focusRing = "focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 rounded";

function Cover({ a, eager }: { a: LearnArticle; eager?: boolean }) {
  return a.cover ? (
    <img
      {...responsiveImage(a.cover.jpg, "(min-width: 1024px) 420px, (min-width: 768px) 45vw, 104px", 960)}
      alt={`Cover image for “${a.title}”`}
      width={1280}
      height={720}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      {...fetchPriority(!!eager)}
      className="block w-full aspect-video object-cover max-md:aspect-square"
    />
  ) : (
    <div
      aria-hidden="true"
      className="w-full aspect-video flex items-end p-5 max-md:aspect-square max-md:p-2"
      style={{ background: "linear-gradient(135deg, #faf8f5, #f6f3ee)" }}
    >
      <span className="text-[10px] uppercase tracking-[0.22em] text-gray-500 max-md:hidden">Pure Fire Nutritional</span>
    </div>
  );
}

function TagChips({ tags, activeTag }: { tags: JournalTag[]; activeTag?: string }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5 max-md:hidden" aria-label="Tags">
      {tags.map((t) => (
        <li key={t}>
          <Link
            href={`/learn?tag=${t}`}
            aria-current={activeTag === t ? "true" : undefined}
            className={`inline-block rounded-full px-2 py-0.5 text-xs transition ${focusRing} ${
              activeTag === t ? "bg-orange-100 text-orange-700" : "bg-gray-100 text-gray-600 hover:bg-orange-50 hover:text-orange-600"
            }`}
          >
            {JOURNAL_TAGS[t]}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Card: the cover + title are the article link; tag chips are separate filter links (no nested anchors). */
function ArticleCard({ a, activeTag, eager }: { a: LearnArticle; activeTag?: string; eager?: boolean }) {
  return (
    <article className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-lg border border-gray-200 hover:border-orange-300 hover:shadow-md transition max-md:flex-row max-md:items-center max-md:gap-3 max-md:p-2.5">
      <Link href={a.href} aria-label={`Read “${a.title}”`} className="max-md:w-[104px] max-md:shrink-0 max-md:self-start max-md:overflow-hidden max-md:rounded-md">
        <Cover a={a} eager={eager} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col p-5 max-md:p-0">
        <p className="text-xs text-gray-500">
          {categoryLabel(a.category)} · <time dateTime={a.date}>{formatDate(a.date)}</time>
        </p>
        <h3 className="kt-card mt-1 text-lg font-semibold max-md:text-base max-md:line-clamp-3 text-gray-900 leading-snug">
          <Link href={a.href} className={`hover:text-orange-600 group-hover:text-orange-600 transition-colors ${focusRing}`}>
            {a.title}
            {/* Mobile: whole card is tappable. A real element, not an ::after, so it does not count as a layout shift when the page mounts. */}
            <span aria-hidden="true" className="absolute inset-0 md:hidden" />
          </Link>
        </h3>
        <p className={`mt-2 text-sm text-gray-600 leading-relaxed line-clamp-3 max-md:hidden`}>{a.description}</p>
        <TagChips tags={a.tags} activeTag={activeTag} />
      </div>
    </article>
  );
}

/** Desktop: sidebar box. Mobile (<768px): a compact horizontal snap strip; `mobileLead` is shown first on mobile only. */
function SidebarList({ title, note, items, mobileHidden, mobileLead }: { title: string; note?: string; items: LearnArticle[]; mobileHidden?: boolean; mobileLead?: LearnArticle }) {
  const item = (a: LearnArticle, cls: string) => (
    <li key={a.href} className={`py-3 ${cls} max-md:w-52 max-md:shrink-0 max-md:snap-start max-md:rounded-lg max-md:!border max-md:!border-gray-200 max-md:px-3 max-md:py-2`}>
      <span className="block text-[11px] uppercase tracking-wider text-gray-500">{categoryLabel(a.category)}</span>
      <Link href={a.href} aria-label={`Read “${a.title}”`} className={`text-sm font-medium text-gray-900 hover:text-orange-600 max-md:line-clamp-2 max-md:min-h-[44px] ${focusRing}`}>
        {a.navLabel ?? a.title}
      </Link>
    </li>
  );
  return (
    <section aria-labelledby={`side-${title}`} className={`rounded-lg border border-gray-200 p-5 max-md:border-0 max-md:p-0 ${mobileHidden ? "max-md:hidden" : ""}`}>
      <h2 id={`side-${title}`} className="text-xs font-semibold uppercase tracking-widest text-orange-500">
        {title}
      </h2>
      {note && <p className="mt-1 text-xs text-gray-500 max-md:hidden">{note}</p>}
      <ol className="mt-3 divide-y divide-gray-100 max-md:mt-2 max-md:-mx-4 max-md:flex max-md:snap-x max-md:snap-mandatory max-md:scroll-px-4 max-md:gap-2 max-md:divide-y-0 max-md:overflow-x-auto max-md:px-4 max-md:pb-2">
        {items.map((a, i) => item(a, `md:first:pt-1 ${i === items.length - 1 ? "md:pb-0" : ""}`))}
        {mobileLead && !items.some((a) => a.href === mobileLead.href) && item(mobileLead, "md:hidden max-md:order-first")}
      </ol>
    </section>
  );
}

export default function Journal() {
  // Prerender has no query string; read it only after mount so hydration matches the static HTML.
  const search = useSearch();
  const [, navigate] = useLocation();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const params = new URLSearchParams(mounted ? search : "");
  const rawCat = params.get("category");
  const rawTag = params.get("tag");
  const category: JournalCategory | undefined = isCategory(rawCat) ? rawCat : undefined;
  const tag: JournalTag | undefined = !category && isTag(rawTag) ? rawTag : undefined;
  const filtered = category
    ? JOURNAL_ARTICLES.filter((a) => a.category === category)
    : tag
      ? JOURNAL_ARTICLES.filter((a) => a.tags.includes(tag))
      : null;

  const list = filtered ?? JOURNAL_ARTICLES;
  useKineticReveal(".kt-card", [category, tag]);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <PageSeo title={JOURNAL_TITLE} description={JOURNAL_DESCRIPTION} path="/learn" />
      <Navigation />
      <main className="flex-1">
        <div className="max-w-6xl mx-auto px-4 py-16">
          <span className="text-xs font-semibold uppercase tracking-widest text-orange-500">Education</span>
          <KineticHeading className="text-4xl font-bold text-gray-900 mt-2 mb-3 leading-tight" text="Longevity Journal" />
          <KineticHeading as="p" className="text-gray-500 mb-8 max-w-2xl" delay={150} text="Discover a different way of thinking about health and longevity through Pure Fire Nutritional." />

          <nav aria-label="Journal categories" className="mb-10 max-md:mb-8">
            {/* Mobile: native dropdown. Chip links stay in the DOM (hidden <768px) for no-JS and crawlers. */}
            <label htmlFor="journal-category" className="sr-only">Filter by category</label>
            <div className="relative md:hidden">
              <select
                id="journal-category"
                value={category ?? (tag ? `tag:${tag}` : "")}
                onChange={(e) => navigate(e.target.value ? `/learn?category=${e.target.value}` : "/learn")}
                className={`h-11 w-full appearance-none rounded-lg border border-gray-200 bg-white pl-4 pr-10 text-sm text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400`}
              >
                <option value="">All articles</option>
                {JOURNAL_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
                {tag && <option value={`tag:${tag}`} disabled>{`Tagged “${JOURNAL_TAGS[tag]}”`}</option>}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
            </div>
            <ul className="flex flex-wrap gap-2 max-md:hidden">
              <li>
                <Link href="/learn" aria-current={!filtered ? "page" : undefined} className={chip(!filtered)}>
                  All articles
                </Link>
              </li>
              {JOURNAL_CATEGORIES.map((c) => (
                <li key={c.id}>
                  <Link href={`/learn?category=${c.id}`} aria-current={category === c.id ? "page" : undefined} className={chip(category === c.id)}>
                    {c.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* DOM order = mobile order: the article grid first, then the sidebar. */}
          <div className="grid gap-10 max-md:gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <section aria-labelledby="grid-heading" className="min-w-0">
              <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
                <h2 id="grid-heading" className="text-2xl font-semibold text-gray-900">
                  {category ? categoryLabel(category) : tag ? `Tagged “${JOURNAL_TAGS[tag]}”` : "All articles"}
                  <span className="ml-2 text-base font-normal text-gray-500">({list.length})</span>
                </h2>
                {filtered && (
                  <Link href="/learn" className={`text-sm text-orange-600 hover:underline ${focusRing}`}>
                    ← All articles
                  </Link>
                )}
              </div>
              <ul className="grid gap-6 max-md:gap-3 md:grid-cols-2">
                {list.map((a, i) => (
                  <li key={a.href} className="min-w-0">
                    <ArticleCard a={a} activeTag={tag} eager={i < 2} />
                  </li>
                ))}
              </ul>
            </section>

            <aside aria-label="Reference and start here" className="space-y-6 max-md:order-first max-md:min-w-0 max-md:space-y-0">
              <SidebarList title="Reference" items={pinnedArticles()} mobileHidden />
              <SidebarList title="Start here" note="Editor's picks: one foundational read per topic." items={startHereArticles()} mobileLead={pinnedArticles().find((a) => a.tags.includes("glossary"))} />
            </aside>

          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
