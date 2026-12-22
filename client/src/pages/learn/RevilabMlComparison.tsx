import KineticHeading from "@/components/kinetic/KineticHeading";
import { useKineticReveal } from "@/components/kinetic/useKineticReveal";
import { Helmet } from "react-helmet-async";
import PageSeo from "@/components/seo/PageSeo";
import { requirePageHead } from "@/lib/seo/publicHeads";
import { Link } from "wouter";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import LearnProductStrip from "@/components/learn/LearnProductStrip";
import { ORGANIZATION_REF, JULIA_PERSON_REF } from "@/lib/seo";
// Body text: Editorial approved draft (longevity-journal/revilab-ml-01-ml-03.md), 2026-12-22.
const PATH = "/learn/revilab-ml-01-vs-ml-03";
const { title: TITLE, description: DESCRIPTION } = requirePageHead(PATH);
const HEADLINE = "Revilab ML 01 and ML 03: Combination Peptide Courses, Explained by Their Ingredients";
const HERO_JPG = "/images/learn/revilab-ml-01-ml-03-hero.jpg";
const HERO_WEBP = "/images/learn/revilab-ml-01-ml-03-hero.webp";
const HERO_ALT =
  "Pure Fire Nutritional Longevity Journal banner showing Revilab ML 01 (AA-1, AA-3, AA-10) and Revilab ML 03 (AA-5, AA-6, AA-7) 30-capsule combination peptide boxes with white capsules in front of sunlit water and olive branches, with the headline \"Revilab ML 01 and ML 03: Combination peptide courses, explained by their ingredients.\" and \"Capsules. No needles. Ever.\"";

const FAQS = [
  {
    q: "What is the difference between Revilab ML 01 and ML 03?",
    a: "Both are 30-capsule oral courses taken as one capsule daily for four to six weeks. They differ in their peptide complexes and added nutrients. ML 01 combines the pineal (Epitalon), immune (Vilon), and liver (Ovagen) sequences with resveratrol and vitamins A, C, and E. ML 03 combines the brain (Pinealon), retina (Normoftal), and vascular-wall (Vesugen) sequences with astaxanthin, lutein, zeaxanthin, and B vitamins.",
  },
  {
    q: "What is Revilab ML 01 used for?",
    a: "ML 01 is a dietary supplement formulated around pineal, B-cell immune, and liver peptide complexes. Those are the tissues associated with its ingredients, not established effects of the finished product. It is not intended to diagnose, treat, cure, or prevent any disease.",
  },
  {
    q: "What is Revilab ML 03 used for?",
    a: "ML 03 is a dietary supplement formulated around brain, retina, and vascular-wall peptide complexes, with carotenoids and B vitamins. It is not a treatment for eye or neurological disease.",
  },
  {
    q: "What are the AA numbers on Revilab boxes?",
    a: "AA numbers are the manufacturer's codes for the synthetic short-peptide complexes in Revilab formulas. In ML 01, AA-1 is Ala-Glu-Asp-Gly, AA-3 is Lys-Glu, and AA-10 is Glu-Asp-Leu. In ML 03, AA-5 is Glu-Asp-Arg, AA-6 is Lys-Glu, and AA-7 is Lys-Glu-Asp.",
  },
  {
    q: "Is Pinealon a pineal peptide?",
    a: "No. Despite its name, Pinealon (Glu-Asp-Arg) is associated with brain tissue. The pineal sequence in ML 01 is AA-1, Ala-Glu-Asp-Gly, the Epitalon sequence.",
  },
  {
    q: "How long is a Revilab ML course?",
    a: "The manufacturer's labeled directions for both ML 01 and ML 03 are one capsule once a day for four to six weeks. Follow the directions on your lot label, and ask a healthcare professional before changing a serving amount or duration.",
  },
  {
    q: "Do Revilab ML 01 and ML 03 contain lactose?",
    a: "Current ML 01 and ML 03 ingredient lists include lactose. If you have a lactose or dairy sensitivity, check the label on your lot before use.",
  },
  {
    q: "Where can I buy Revilab ML 01 and ML 03 in the U.S.?",
    a: "Pure Fire Nutritional is an authorized U.S. retailer of Khavinson peptide bioregulators, including Revilab ML 01 and Revilab ML 03. Wherever you buy, ask for the lot number, expiry date, and certificate of analysis for that exact lot.",
  },
] as const;

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Article",
      headline: HEADLINE,
      description: DESCRIPTION,
      mainEntityOfPage: "https://www.purefirenutritional.com" + PATH,
      inLanguage: "en-US",
      image: "https://www.purefirenutritional.com" + HERO_JPG,
      author: JULIA_PERSON_REF,
      publisher: ORGANIZATION_REF,
      about: [
        { "@type": "Thing", name: "Revilab ML 01" },
        { "@type": "Thing", name: "Revilab ML 03" },
        { "@type": "Thing", name: "Khavinson peptide bioregulators" },
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  ],
} as const;

export default function ArticleRevilabMlComparison() {
  useKineticReveal("main h2");
  return (
    <div className="min-h-screen flex flex-col bg-white">
      <PageSeo
        title={TITLE}
        description={DESCRIPTION}
        path={PATH}
        type="article"
        image={HERO_JPG}
        imageAlt={HERO_ALT}
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(JSON_LD)}</script>
      </Helmet>
      <Navigation />
      <main className="flex-1">
        <div className="max-w-3xl mx-auto px-4 py-16">

          <div className="mb-6">
            <Link href="/learn" className="text-sm text-orange-600 hover:underline">← Longevity Journal</Link>
          </div>

          <span className="text-xs font-semibold uppercase tracking-widest text-orange-500">Science</span>
          <KineticHeading className="text-4xl font-bold text-gray-900 mt-2 mb-4 leading-tight" text={HEADLINE} />
          <p className="text-gray-400 text-sm mb-8">
            <em>By Julia Shulman, co-founder, Pure Fire Nutritional</em>
          </p>

          <div className="mb-10">
            <picture>
              <source srcSet={HERO_WEBP} type="image/webp" />
              <img
                src={HERO_JPG}
                alt={HERO_ALT}
                width={1600}
                height={900}
                className="w-full h-auto rounded-lg"
              />
            </picture>
          </div>

          <div className="prose prose-gray max-w-none space-y-6 text-gray-700 leading-relaxed">

            <p><strong>Quick answer:</strong> Revilab ML 01 and Revilab ML 03 are both 30-capsule oral combination courses from the Khavinson peptide bioregulator tradition, taken as one capsule daily for four to six weeks. They differ in their three peptide complexes. ML 01 combines pineal (AA-1, the Epitalon sequence), immune (AA-3, the Vilon sequence), and liver (AA-10, the Ovagen sequence) peptides with resveratrol and vitamins A, C, and E. ML 03 combines brain (AA-5, Pinealon), retina (AA-6, Normoftal), and vascular-wall (AA-7, Vesugen) peptides with astaxanthin, lutein, zeaxanthin, and B vitamins.</p>

            <p>Most peptide bioregulators ask you to choose one tissue. Revilab ML asks a different question: what happens when related tissues are supported in the same course?</p>

            <p>Revilab ML 01 combines pineal, immune, and liver peptide complexes. Revilab ML 03 combines brain, retina, and vascular-wall peptide complexes. Both are oral dietary supplement capsules from the Khavinson peptide bioregulator tradition. Both contain 30 capsules and are taken as a defined course — one capsule daily for four to six weeks — rather than as open-ended daily supplementation.</p>

            <p>At Pure Fire Nutritional, we sell the biology and the quality. That means naming every peptide sequence, separating formulation logic from proven effect, and making the batch behind the box checkable before you buy.</p>

            <h2 id="contents" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">Contents</h2>

            <ul className="list-disc pl-6 space-y-2"><li><a href="#why-revilab-combines-peptides" className="text-orange-600 hover:underline">Why Revilab combines peptides</a></li><li><a href="#revilab-ml-01-pineal-immune-and-liver" className="text-orange-600 hover:underline">Revilab ML 01: pineal, immune, and liver</a></li><li><a href="#revilab-ml-03-brain-retina-and-vascular-wall" className="text-orange-600 hover:underline">Revilab ML 03: brain, retina, and vascular wall</a></li><li><a href="#revilab-ml-01-vs-ml-03-side-by-side-comparison" className="text-orange-600 hover:underline">Revilab ML 01 vs ML 03: side-by-side comparison</a></li><li><a href="#what-the-research-shows" className="text-orange-600 hover:underline">What the research shows</a></li><li><a href="#quality-is-part-of-the-product" className="text-orange-600 hover:underline">Quality is part of the product</a></li><li><a href="#safety-and-suitability" className="text-orange-600 hover:underline">Safety and suitability</a></li><li><a href="#the-pure-fire-position" className="text-orange-600 hover:underline">The Pure Fire position</a></li><li><a href="#frequently-asked-questions" className="text-orange-600 hover:underline">Frequently asked questions</a></li><li><a href="#sources" className="text-orange-600 hover:underline">Sources</a></li></ul>

            <h2 id="why-revilab-combines-peptides" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">Why Revilab combines peptides</h2>

            <p>Professor Vladimir Khavinson's research proposed that ultra-short peptides — mostly two to four amino acids — act as regulatory signals for the tissues they are associated with. In the research describing them, these peptides are proposed to influence gene expression in those tissues (<a href="https://pubmed.ncbi.nlm.nih.gov/34834147/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Khavinson et al., 2021</a>). <strong>Small enough to reach the cell nucleus</strong> is the shorthand for that model: in one laboratory study, fluorescent-labeled Epitalon and Pinealon were seen inside the nucleus of cultured human cells (<a href="https://pubmed.ncbi.nlm.nih.gov/22117547/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Fedoreyeva et al., 2011</a>). This remains a proposed model, not a confirmed mechanism in people, and the human evidence for the finished oral combinations remains limited. For background, see our explainers on <Link href="/learn/what-are-khavinson-peptide-bioregulators" className="text-orange-600 hover:underline">what Khavinson peptide bioregulators are</Link> and <a href="https://theshortpeptide.com/peptide-bioregulators" target="_blank" rel="nofollow noopener noreferrer" className="text-orange-600 hover:underline">The Short Peptide's guide to peptide bioregulators</a>.</p>

            <p>A single-peptide product follows one tissue. A Revilab ML formula follows a system:</p>

            <ul className="list-disc pl-6 space-y-2"><li><strong>ML 01:</strong> pineal regulation, immune regulation, and liver metabolism.</li><li><strong>ML 03:</strong> brain tissue, retinal tissue, and the vascular wall that supports circulation to both.</li></ul>

            <p>Each formula then adds nutrients selected for the same system. ML 01 adds resveratrol and antioxidant vitamins. ML 03 adds astaxanthin, lutein, zeaxanthin, and B vitamins. Both add choline and omega-3 alpha-linolenic acid.</p>

            <p>The combination is the product design. It has not been clinically shown to be stronger than taking the component peptides separately, and Pure Fire does not claim that it has. If you are new to the category, our article on <Link href="/learn/oral-vs-injectable-peptide-bioregulators-digestion-delivery" className="text-orange-600 hover:underline">oral vs. injectable peptide bioregulators</Link> explains how swallowed capsules differ from the injectable preparations used in much of the older research.</p>

            <h2 id="revilab-ml-01-pineal-immune-and-liver" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">Revilab ML 01: pineal, immune, and liver</h2>

            <p>Revilab ML 01 contains three defined synthetic peptide complexes:</p>

            <p><strong>AA-1 — Ala-Glu-Asp-Gly.</strong> This is the Epitalon sequence, associated in Khavinson research with the pineal gland, the neuroendocrine gland involved in circadian timing. Researchers at the St. Petersburg Institute identified this tetrapeptide inside the pineal polypeptide complex (<a href="https://pubmed.ncbi.nlm.nih.gov/29124531/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Khavinson et al., 2017</a>). See also <a href="https://theshortpeptide.com/khavinson-pineal-peptides-evidence" target="_blank" rel="nofollow noopener noreferrer" className="text-orange-600 hover:underline">The Short Peptide's pineal peptide evidence map</a>.</p>

            <p><strong>AA-3 — Lys-Glu.</strong> This is the Vilon sequence, assigned in ML 01 to B-link immune regulation. Vilon was one of five Khavinson peptides tested in a 2022 study of cultured human immune cells (<a href="https://pubmed.ncbi.nlm.nih.gov/35408963/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Avolio et al., 2022</a>), and it was among the short peptides studied in white blood cells from older adults (<a href="https://pubmed.ncbi.nlm.nih.gov/15085253/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Khavinson et al., 2004</a>).</p>

            <p><strong>AA-10 — Glu-Asp-Leu.</strong> This is the Ovagen sequence, assigned in ML 01 to the liver. Ovagen is not Livagen; Livagen is a different four-amino-acid sequence. Search interest in "ovagen vs livagen" reflects how often the two names are mixed up. Pure Fire also sells <Link href="/products/ovagen" className="text-orange-600 hover:underline">Ovagen</Link> as a single-peptide product.</p>

            <p>The capsule also contains resveratrol from Japanese knotweed, choline bitartrate, omega-3 alpha-linolenic acid, vitamins A, C, and E, and the amino acids L-glutamic acid and L-aspartic acid.</p>

            <p>Overseas Revilab marketing sometimes calls ML 01 an "anti-age and oncoprotector" formula. Pure Fire does not use that language. ML 01 is a dietary supplement. It is not intended to diagnose, treat, cure, or prevent cancer or any other disease, and no direct clinical trial of the finished ML 01 capsule was found in our research review.</p>

            <p>Choose ML 01 when the formulation you want is the systemic one: pineal, immune, and liver peptide complexes in a single four-to-six-week course, with resveratrol and antioxidant vitamins in the same capsule.</p>

            <p><Link href="/products/revilab-ml-01" className="text-orange-600 hover:underline">View Revilab ML 01</Link></p>

            <h2 id="revilab-ml-03-brain-retina-and-vascular-wall" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">Revilab ML 03: brain, retina, and vascular wall</h2>

            <p>Revilab ML 03 contains a different three-peptide combination:</p>

            <p><strong>AA-5 — Glu-Asp-Arg.</strong> This is <Link href="/products/pinealon" className="text-orange-600 hover:underline">Pinealon</Link>, associated with brain tissue. Despite the name, Pinealon is a brain peptide, not a pineal peptide. Laboratory studies have examined Pinealon in cultured nerve cells (<a href="https://pubmed.ncbi.nlm.nih.gov/21978084/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Khavinson et al., 2011</a>) and in neurons grown from skin cells of older donors (<a href="https://pubmed.ncbi.nlm.nih.gov/39518916/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Kraskovskaya et al., 2024</a>).</p>

            <p><strong>AA-6 — Lys-Glu.</strong> This is the Normoftal sequence, assigned in ML 03 to the retina. It is the same two-amino-acid sequence as AA-3 in ML 01, where it is assigned to immune regulation — a reminder that short-peptide research does not always map one sequence to only one tissue. A 2013 study examined this Lys-Glu dipeptide, alongside AEDG, in embryonic retinal cell cultures (<a href="https://pubmed.ncbi.nlm.nih.gov/23667897/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Khavinson et al., 2013</a>).</p>

            <p><strong>AA-7 — Lys-Glu-Asp.</strong> This is <Link href="/products/vesugen" className="text-orange-600 hover:underline">Vesugen</Link>, associated with the vascular wall. In a laboratory study of ageing human cell cultures, Vesugen raised markers of cell differentiation that had declined in older cultures (<a href="https://pubmed.ncbi.nlm.nih.gov/22808515/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Khavinson et al., 2012</a>). Our journal article on <Link href="/learn/vesugen-research-safety" className="text-orange-600 hover:underline">Vesugen research and safety</Link> walks through what the laboratory and human reports show, and what they don't.</p>

            <p>The capsule also contains astaxanthin from <em>Haematococcus pluvialis</em>, marigold flower extract providing lutein and zeaxanthin, choline bitartrate, omega-3 alpha-linolenic acid, and vitamins B1, B2, and B6.</p>

            <p>Overseas copy sometimes presents ML 03 for retinal disease, nervous-system disease, and rehabilitation after cerebral circulation disorders. Pure Fire does not make those claims. ML 03 is a dietary supplement for adults who want the brain–retina–vascular formulation, not a treatment for eye or neurological disease.</p>

            <p>Choose ML 03 when the formulation you want is the neurovisual one: brain, retina, and vascular-wall peptide complexes in a single course, with carotenoids and B vitamins in the same capsule.</p>

            <p><Link href="/products/revilab-ml-03" className="text-orange-600 hover:underline">View Revilab ML 03</Link></p>

            <h2 id="revilab-ml-01-vs-ml-03-side-by-side-comparison" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">Revilab ML 01 vs ML 03: side-by-side comparison</h2>

            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="w-full min-w-[34rem] text-sm text-left [overflow-wrap:normal]">
                <thead className="bg-gray-50 text-gray-900">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold align-top"></th>
                    <th scope="col" className="px-3 py-2 font-semibold align-top">Revilab ML 01</th>
                    <th scope="col" className="px-3 py-2 font-semibold align-top">Revilab ML 03</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-gray-200 align-top">
                    <th scope="row" className="px-3 py-2 font-semibold text-gray-900 whitespace-nowrap">Peptide complexes</th>
                    <td className="px-3 py-2">AA-1 pineal, AA-3 immune, AA-10 liver</td>
                    <td className="px-3 py-2">AA-5 brain, AA-6 retina, AA-7 vascular wall</td>
                  </tr>
                  <tr className="border-t border-gray-200 align-top">
                    <th scope="row" className="px-3 py-2 font-semibold text-gray-900 whitespace-nowrap">Named sequences</th>
                    <td className="px-3 py-2">Epitalon (Ala-Glu-Asp-Gly), Vilon (Lys-Glu), Ovagen (Glu-Asp-Leu)</td>
                    <td className="px-3 py-2">Pinealon (Glu-Asp-Arg), Normoftal (Lys-Glu), Vesugen (Lys-Glu-Asp)</td>
                  </tr>
                  <tr className="border-t border-gray-200 align-top">
                    <th scope="row" className="px-3 py-2 font-semibold text-gray-900 whitespace-nowrap">Added nutrients</th>
                    <td className="px-3 py-2">Resveratrol, choline, omega-3, vitamins A/C/E, glutamic and aspartic acid</td>
                    <td className="px-3 py-2">Astaxanthin, lutein/zeaxanthin, choline, omega-3, vitamins B1/B2/B6</td>
                  </tr>
                  <tr className="border-t border-gray-200 align-top">
                    <th scope="row" className="px-3 py-2 font-semibold text-gray-900 whitespace-nowrap">Course</th>
                    <td className="px-3 py-2">1 capsule daily, 4–6 weeks</td>
                    <td className="px-3 py-2">1 capsule daily, 4–6 weeks</td>
                  </tr>
                  <tr className="border-t border-gray-200 align-top">
                    <th scope="row" className="px-3 py-2 font-semibold text-gray-900 whitespace-nowrap">Pack</th>
                    <td className="px-3 py-2">30 capsules</td>
                    <td className="px-3 py-2">30 capsules</td>
                  </tr>
                  <tr className="border-t border-gray-200 align-top">
                    <th scope="row" className="px-3 py-2 font-semibold text-gray-900 whitespace-nowrap">Product page</th>
                    <td className="px-3 py-2"><Link href="/products/revilab-ml-01" className="text-orange-600 hover:underline">Revilab ML 01</Link></td>
                    <td className="px-3 py-2"><Link href="/products/revilab-ml-03" className="text-orange-600 hover:underline">Revilab ML 03</Link></td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p>Follow the meal timing printed on your lot label. Manufacturer and catalogue directions have appeared both as "with meals" and "before meals," so the box in your hand is the authority for that batch.</p>

            <h2 id="what-the-research-shows" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">What the research shows</h2>

            <p>The component peptides in ML 01 and ML 03 have laboratory and animal research behind them, and some have small human reports in the Russian-language literature. Khavinson's group has published extensively on short peptides, gene expression, and ageing biology over several decades (<a href="https://pubmed.ncbi.nlm.nih.gov/34834147/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Khavinson et al., 2021</a>). For example, the Lys-Glu dipeptide (KE) and the Lys-Glu-Asp tripeptide (KED) changed the activity of several genes linked to cell ageing in cultured human stem cells (<a href="https://pubmed.ncbi.nlm.nih.gov/32399807/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Ashapkin et al., 2020</a>), and a 2022 review discusses KED among peptides studied in cells of the heart and blood vessels (<a href="https://pubmed.ncbi.nlm.nih.gov/36611900/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">Khavinson et al., 2022</a>).</p>

            <p>Our product pages describe biological focus and formulation, not established effects. A supplement course can be interesting, rationally designed, and worth choosing with open eyes without being presented as proven medicine. To see how a proposed mechanism differs from a measured result, read <Link href="/learn/bioregulator-organ-pairings-mechanism-vs-evidence" className="text-orange-600 hover:underline">bioregulator organ pairings: proposed mechanism vs. measured evidence</Link>, or <a href="https://theshortpeptide.com/how-to-read-peptide-research" target="_blank" rel="nofollow noopener noreferrer" className="text-orange-600 hover:underline">The Short Peptide's guide to reading peptide research</a>.</p>

            <h2 id="quality-is-part-of-the-product" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">Quality is part of the product</h2>

            <p>Revilab comes from the Peptides / NPCRIZ lineage in the Khavinson and St. Petersburg Institute tradition, with European licensing through SIA NPCRIZ Europe in Latvia. Finished-product manufacture documented in current listings is in Russia, including Farmakor Production for ML 01 and ML 03. Country names in retailer copy are often blurred together; the identifiable manufacturer, registration, lot number, and expiry date on the actual box are the checkable facts. Our <Link href="/learn/cytomaxes-cytogens-a-numbers-glossary" className="text-orange-600 hover:underline">glossary of Cytomaxes, Cytogens and A-numbers</Link> explains how these product codes are organized.</p>

            <p>Pure Fire Nutritional is an <Link href="/about/authorized-retailer" className="text-orange-600 hover:underline">authorized U.S. retailer</Link> for these products. Before you buy any Revilab formula — from us or anyone else — ask:</p>

            <ol className="list-decimal pl-6 space-y-2"><li>Can I see the lot number and expiry date before purchase?</li><li>Is there a certificate of analysis for that exact lot?</li><li>Does the ingredient list match the current formulation, including allergens?</li><li>Is the stock current, sealed, and shipped from identifiable inventory?</li><li>Is the seller making disease claims a supplement seller should not make?</li></ol>

            <p>Discount pricing with a high minimum order, a long unexplained wait, or old stock approaching expiry is not a saving if the batch cannot be verified. Ask for the lot number and expiry date before buying, not after. For a fuller checklist, see <Link href="/learn/how-to-choose-a-peptide-bioregulator-retailer" className="text-orange-600 hover:underline">how to choose a peptide bioregulator retailer</Link>, and for what each document shows, <Link href="/learn/registration-certificate-vs-certificate-of-analysis" className="text-orange-600 hover:underline">registration certificate vs. certificate of analysis</Link>. Once you have your box, you can look up its lot on our <Link href="/batch-passport" className="text-orange-600 hover:underline">Batch Passport</Link>.</p>

            <p>Current ML 01 and ML 03 ingredient lists include lactose. Older online listings for ML 01 sometimes show gelatin and griffonia extract; if a listing shows those ingredients, ask whether it describes current stock or copied older copy, and check the label on the lot offered to you.</p>

            <h2 id="safety-and-suitability" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">Safety and suitability</h2>

            <p>Revilab ML 01 and ML 03 are dietary supplements for adults. They are not medicines.</p>

            <p>Do not use during pregnancy or breastfeeding unless your doctor advises it. ML 01 contains vitamin A, which requires particular caution in pregnancy. Consult a healthcare professional before use if you take medication, are managing a medical condition, or have an allergy or sensitivity to any listed ingredient, including lactose. Stop use and seek medical advice if you experience an adverse reaction. Keep out of reach of children.</p>

            <p>If you take anticoagulant or antiplatelet medication, discuss ML 01's resveratrol and omega-3 content with your clinician before starting. If you are sensitive to B vitamins or need to know the exact vitamin B6 amount in ML 03, ask for the lot label before purchase; the amount is not disclosed in the online listings reviewed for this article.</p>

            <h2 id="the-pure-fire-position" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">The Pure Fire position</h2>

            <p>Revilab ML 01 and ML 03 are combination courses built on a clear idea: related tissues, related peptides, one capsule.</p>

            <p>ML 01 is the pineal–immune–liver formula. ML 03 is the brain–retina–vascular formula. We stock them as oral supplement capsules, name their sequences, keep formulation logic separate from proven effect, and stand behind identifiable, current, lot-checkable stock.</p>

            <p>That is the biology. That is the quality. The choice of course is yours.</p>

            <h2 id="frequently-asked-questions" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">Frequently asked questions</h2>

            <h3 className="text-xl font-semibold text-gray-900 mt-8 mb-2">What is the difference between Revilab ML 01 and ML 03?</h3>

            <p>Both are 30-capsule oral courses taken as one capsule daily for four to six weeks. They differ in their peptide complexes and added nutrients. ML 01 combines the pineal (Epitalon), immune (Vilon), and liver (Ovagen) sequences with resveratrol and vitamins A, C, and E. ML 03 combines the brain (Pinealon), retina (Normoftal), and vascular-wall (Vesugen) sequences with astaxanthin, lutein, zeaxanthin, and B vitamins.</p>

            <h3 className="text-xl font-semibold text-gray-900 mt-8 mb-2">What is Revilab ML 01 used for?</h3>

            <p>ML 01 is a dietary supplement formulated around pineal, B-cell immune, and liver peptide complexes. Those are the tissues associated with its ingredients, not established effects of the finished product. It is not intended to diagnose, treat, cure, or prevent any disease.</p>

            <h3 className="text-xl font-semibold text-gray-900 mt-8 mb-2">What is Revilab ML 03 used for?</h3>

            <p>ML 03 is a dietary supplement formulated around brain, retina, and vascular-wall peptide complexes, with carotenoids and B vitamins. It is not a treatment for eye or neurological disease.</p>

            <h3 className="text-xl font-semibold text-gray-900 mt-8 mb-2">What are the AA numbers on Revilab boxes?</h3>

            <p>AA numbers are the manufacturer's codes for the synthetic short-peptide complexes in Revilab formulas. In ML 01, AA-1 is Ala-Glu-Asp-Gly, AA-3 is Lys-Glu, and AA-10 is Glu-Asp-Leu. In ML 03, AA-5 is Glu-Asp-Arg, AA-6 is Lys-Glu, and AA-7 is Lys-Glu-Asp.</p>

            <h3 className="text-xl font-semibold text-gray-900 mt-8 mb-2">Is Pinealon a pineal peptide?</h3>

            <p>No. Despite its name, Pinealon (Glu-Asp-Arg) is associated with brain tissue. The pineal sequence in ML 01 is AA-1, Ala-Glu-Asp-Gly, the Epitalon sequence.</p>

            <h3 className="text-xl font-semibold text-gray-900 mt-8 mb-2">How long is a Revilab ML course?</h3>

            <p>The manufacturer's labeled directions for both ML 01 and ML 03 are one capsule once a day for four to six weeks. Follow the directions on your lot label, and ask a healthcare professional before changing a serving amount or duration.</p>

            <h3 className="text-xl font-semibold text-gray-900 mt-8 mb-2">Do Revilab ML 01 and ML 03 contain lactose?</h3>

            <p>Current ML 01 and ML 03 ingredient lists include lactose. If you have a lactose or dairy sensitivity, check the label on your lot before use.</p>

            <h3 className="text-xl font-semibold text-gray-900 mt-8 mb-2">Where can I buy Revilab ML 01 and ML 03 in the U.S.?</h3>

            <p>Pure Fire Nutritional is an authorized U.S. retailer of Khavinson peptide bioregulators, including <Link href="/products/revilab-ml-01" className="text-orange-600 hover:underline">Revilab ML 01</Link> and <Link href="/products/revilab-ml-03" className="text-orange-600 hover:underline">Revilab ML 03</Link>. Wherever you buy, ask for the lot number, expiry date, and certificate of analysis for that exact lot.</p>

            <LearnProductStrip productIds={["revilab-ml-01", "revilab-ml-03"]} />

            <hr className="my-10 border-gray-200" />

            <p><em>These statements have not been evaluated by the Food and Drug Administration. This product is not intended to diagnose, treat, cure, or prevent any disease.</em></p>

            <p><em>Ingredient and manufacturer details in this article were checked against current European Revilab listings and Pure Fire product pages on 19 December 2026. Always follow the label on your lot.</em></p>

            <h2 id="sources" className="text-2xl font-semibold text-gray-900 mt-10 mb-3 scroll-mt-24">Sources</h2>

            <p><strong>Scientific literature</strong> (each record checked in PubMed on December 22, 2026)</p>

            <ol className="list-decimal pl-6 space-y-2"><li>Khavinson VK, Popovich IG, Linkova NS, Mironova ES, Ilina AR. Peptide Regulation of Gene Expression: A Systematic Review. <em>Molecules.</em> 2021;26(22):7053. <a href="https://pubmed.ncbi.nlm.nih.gov/34834147/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 34834147</a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8619776/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PMC8619776</a> · <a href="https://doi.org/10.3390/molecules26227053" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.3390/molecules26227053</a></li><li>Fedoreyeva LI, Kireev II, Khavinson VKh, Vanyushin BF. Penetration of short fluorescence-labeled peptides into the nucleus in HeLa cells and in vitro specific interaction of the peptides with deoxyribooligonucleotides and DNA. <em>Biochemistry (Mosc).</em> 2011;76(11):1210-9. <a href="https://pubmed.ncbi.nlm.nih.gov/22117547/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 22117547</a> · <a href="https://doi.org/10.1134/S0006297911110022" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.1134/S0006297911110022</a></li><li>Khavinson VK, Kopylov AT, Vaskovsky BV, Ryzhak GA, Lin'kova NS. Identification of Peptide AEDG in the Polypeptide Complex of the Pineal Gland. <em>Bull Exp Biol Med.</em> 2017;164(1):41-43. <a href="https://pubmed.ncbi.nlm.nih.gov/29124531/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 29124531</a> · <a href="https://doi.org/10.1007/s10517-017-3922-8" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.1007/s10517-017-3922-8</a></li><li>Avolio F, Martinotti S, Khavinson VK, et al. Peptides Regulating Proliferative Activity and Inflammatory Pathways in the Monocyte/Macrophage THP-1 Cell Line. <em>Int J Mol Sci.</em> 2022;23(7):3607. <a href="https://pubmed.ncbi.nlm.nih.gov/35408963/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 35408963</a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8999041/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PMC8999041</a> · <a href="https://doi.org/10.3390/ijms23073607" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.3390/ijms23073607</a></li><li>Khavinson VKh, Lezhava TA, Malinin VV. Effects of short peptides on lymphocyte chromatin in senile subjects. <em>Bull Exp Biol Med.</em> 2004;137(1):78-81. <a href="https://pubmed.ncbi.nlm.nih.gov/15085253/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 15085253</a> · <a href="https://doi.org/10.1023/b:bebm.0000024393.40560.05" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.1023/b:bebm.0000024393.40560.05</a></li><li>Khavinson V, Ribakova Y, Kulebiakin K, et al. Pinealon increases cell viability by suppression of free radical levels and activating proliferative processes. <em>Rejuvenation Res.</em> 2011;14(5):535-41. <a href="https://pubmed.ncbi.nlm.nih.gov/21978084/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 21978084</a> · <a href="https://doi.org/10.1089/rej.2011.1172" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.1089/rej.2011.1172</a></li><li>Kraskovskaya N, Linkova N, Sakhenberg E, et al. Short Peptides Protect Fibroblast-Derived Induced Neurons from Age-Related Changes. <em>Int J Mol Sci.</em> 2024;25(21):11363. <a href="https://pubmed.ncbi.nlm.nih.gov/39518916/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 39518916</a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11546785/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PMC11546785</a> · <a href="https://doi.org/10.3390/ijms252111363" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.3390/ijms252111363</a></li><li>Khavinson VKh, Pronyaeva VE, Linkova NS, Trofimova SV. Peptidegic regulation of differentiation of embryonic retinal cells. <em>Bull Exp Biol Med.</em> 2013;155(1):172-4. <a href="https://pubmed.ncbi.nlm.nih.gov/23667897/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 23667897</a> · <a href="https://doi.org/10.1007/s10517-013-2104-6" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.1007/s10517-013-2104-6</a></li><li>Khavinson VKh, Linkova NS, Polyakova VO, et al. Peptides tissue-specifically stimulate cell differentiation during their aging. <em>Bull Exp Biol Med.</em> 2012;153(1):148-51. <a href="https://pubmed.ncbi.nlm.nih.gov/22808515/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 22808515</a> · <a href="https://doi.org/10.1007/s10517-012-1664-1" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.1007/s10517-012-1664-1</a></li><li>Ashapkin V, Khavinson V, Shilovsky G, Linkova N, Vanuyshin B. Gene expression in human mesenchymal stem cell aging cultures: modulation by short peptides. <em>Mol Biol Rep.</em> 2020;47(6):4323-4329. <a href="https://pubmed.ncbi.nlm.nih.gov/32399807/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 32399807</a> · <a href="https://doi.org/10.1007/s11033-020-05506-3" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.1007/s11033-020-05506-3</a></li><li>Khavinson V, Linkova N, Dyatlova A, Kantemirova R, Kozlov K. Senescence-Associated Secretory Phenotype of Cardiovascular System Cells and Inflammaging: Perspectives of Peptide Regulation. <em>Cells.</em> 2022;12(1):106. <a href="https://pubmed.ncbi.nlm.nih.gov/36611900/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 36611900</a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9818427/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PMC9818427</a> · <a href="https://doi.org/10.3390/cells12010106" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">doi:10.3390/cells12010106</a></li></ol>

            <p><strong>Further reading on the Ovagen (Glu-Asp-Leu) sequence.</strong> The indexed EDL studies we checked were rat kidney-injury models, not liver studies, so they are listed here rather than cited as liver evidence: Zamorskii II, et al. <em>Bull Exp Biol Med.</em> 2015;159(6):736-9, <a href="https://pubmed.ncbi.nlm.nih.gov/26515176/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 26515176</a>; Zamorskii II, et al. <em>Bull Exp Biol Med.</em> 2017;163(3):389-93, <a href="https://pubmed.ncbi.nlm.nih.gov/28744634/" target="_blank" rel="noopener noreferrer" className="text-orange-600 hover:underline">PubMed 28744634</a>.</p>

            <p><strong>Product and formulation information</strong></p>

            <ul className="list-disc pl-6 space-y-2"><li>Revilab ML 01 product page, Pure Fire Nutritional: <Link href="/products/revilab-ml-01" className="text-orange-600 hover:underline">purefirenutritional.com/products/revilab-ml-01</Link></li><li>Revilab ML 03 product page, Pure Fire Nutritional: <Link href="/products/revilab-ml-03" className="text-orange-600 hover:underline">purefirenutritional.com/products/revilab-ml-03</Link></li><li>Manufacturer ingredient and directions listings (European Revilab catalogue), checked 19 December 2026; not linked here because the catalogue is also a store.</li><li>Pure Fire authorized retailer information: <Link href="/about/authorized-retailer" className="text-orange-600 hover:underline">purefirenutritional.com/about/authorized-retailer</Link></li><li>How to choose a peptide bioregulator retailer: <Link href="/learn/how-to-choose-a-peptide-bioregulator-retailer" className="text-orange-600 hover:underline">purefirenutritional.com/learn/how-to-choose-a-peptide-bioregulator-retailer</Link></li></ul>

          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
