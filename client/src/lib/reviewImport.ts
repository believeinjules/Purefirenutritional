/**
 * Parse reviews pasted from a spreadsheet (tab-separated) or a CSV file
 * (comma-separated) into rows for Admin → Reviews → Import.
 *
 * Columns, in this order (a header row is optional and may be in any order):
 *   product, name, rating, date, review
 * - product: a product name or id from the catalog (must match exactly one)
 * - name:    "Jane D." / "Jane D" / "Jane Doe" (shown as "Jane D.")
 * - rating:  whole number 1–5
 * - date:    YYYY-MM-DD or M/D/YYYY
 * - review:  the customer's words, unchanged. May be empty (star-only review).
 *
 * The text is never edited here; only the surrounding quotes of a CSV cell are removed.
 */
import { parseReviewerName } from "@shared/reviews";

export type ImportCandidateProduct = { id: string; name: string };

export type ImportRow = {
  /** 1-based line in the paste (after the header), for error messages. */
  line: number;
  productId: string;
  firstName: string;
  lastInitial: string;
  date: string;
  rating: number;
  text: string;
  error?: string;
};

const FIELDS = ["product", "name", "rating", "date", "review"] as const;
type Field = (typeof FIELDS)[number];

const HEADER_ALIASES: Record<string, Field> = {
  product: "product",
  "product id": "product",
  productid: "product",
  name: "name",
  reviewer: "name",
  rating: "rating",
  stars: "rating",
  date: "date",
  review: "review",
  text: "review",
  "review text": "review",
};

/** Split delimited text into rows of cells. Handles "quoted, cells" and "" escapes and newlines inside quotes. */
export function splitDelimited(raw: string, delimiter: "," | "\t"): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const text = raw.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export function normalizeImportDate(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (!m) return null;
  return m[3] + "-" + m[1]!.padStart(2, "0") + "-" + m[2]!.padStart(2, "0");
}

function matchProduct(raw: string, products: ImportCandidateProduct[]): { id?: string; error?: string } {
  const q = raw.trim().toLowerCase();
  if (!q) return { error: "Product is missing" };
  const byId = products.find((p) => p.id === q);
  if (byId) return { id: byId.id };
  const byName = products.filter((p) => p.name.toLowerCase() === q);
  if (byName.length === 1) return { id: byName[0]!.id };
  if (byName.length > 1) return { error: "More than one product is named \"" + raw.trim() + "\"" };
  return { error: "No product matches \"" + raw.trim() + "\" (use the exact product name or id)" };
}

export function parseReviewPaste(raw: string, products: ImportCandidateProduct[]): ImportRow[] {
  const delimiter = raw.includes("\t") ? "\t" : ",";
  const table = splitDelimited(raw, delimiter);
  if (table.length === 0) return [];

  let order: Field[] = [...FIELDS];
  let body = table;
  const header = table[0]!.map((c) => HEADER_ALIASES[c.trim().toLowerCase()]);
  if (header.filter(Boolean).length >= 3) {
    order = header.map((h, i) => h ?? FIELDS[i]!);
    body = table.slice(1);
  }

  return body.map((cells, i) => {
    const get = (f: Field) => cells[order.indexOf(f)] ?? "";
    const text = get("review");
    const name = parseReviewerName(get("name"));
    const ratingRaw = get("rating").trim();
    const rating = /^[1-5]$/.test(ratingRaw) ? Number(ratingRaw) : 0;
    const date = normalizeImportDate(get("date"));
    const product = matchProduct(get("product"), products);
    const error =
      product.error ??
      (!name.firstName ? "Name is missing" : undefined) ??
      (rating === 0 ? "Rating must be a whole number from 1 to 5" : undefined) ??
      (date === null ? "Date must be YYYY-MM-DD or M/D/YYYY" : undefined);
    return {
      line: i + 1,
      productId: product.id ?? "",
      firstName: name.firstName,
      lastInitial: name.lastInitial,
      date: date ?? "",
      rating,
      text,
      ...(error ? { error } : {}),
    };
  });
}
