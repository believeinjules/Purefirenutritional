import { describe, expect, it } from "vitest";
import { normalizeImportDate, parseReviewPaste, splitDelimited } from "./reviewImport";

const products = [
  { id: "cerluten", name: "Cerluten" },
  { id: "endoluten", name: "Endoluten" },
  { id: "revilab-ml-05", name: "Revilab ML 05" },
  { id: "revilab-sl-05", name: "Revilab SL 05" },
];

describe("review paste parser", () => {
  it("reads a spreadsheet paste (tab-separated, header optional) and keeps the text as typed", () => {
    const paste = [
      "product\tname\trating\tdate\treview",
      "Endoluten\tJane D.\t5\t2026-12-14\t  Two  spaces, \"quotes\" and a trailing space ",
    ].join("\n");
    const [row] = parseReviewPaste(paste, products);
    expect(row).toMatchObject({ productId: "endoluten", firstName: "Jane", lastInitial: "D", rating: 5, date: "2026-12-14" });
    expect(row!.error).toBeUndefined();
    expect(row!.text).toBe("  Two  spaces, \"quotes\" and a trailing space ");
  });

  it("supports a stars-only row (empty review cell) and initials-only names", () => {
    const [row] = parseReviewPaste("Cerluten\tA.L.\t5\t2026-12-14\t", products);
    expect(row).toMatchObject({ productId: "cerluten", firstName: "A.L.", lastInitial: "", rating: 5, text: "" });
    expect(row!.error).toBeUndefined();
    const [short] = parseReviewPaste("Cerluten\tA.L.\t5\t2026-12-14", products);
    expect(short!.error).toBeUndefined();
  });

  it("reads CSV with quoted commas and line breaks inside the review", () => {
    const csv = 'product,name,rating,date,review\nCerluten,"Sam Q",4,12/3/2026,"Good, really good.\nSecond line"\n';
    const rows = parseReviewPaste(csv, products);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ date: "2026-12-03", lastInitial: "Q", rating: 4, text: "Good, really good.\nSecond line" });
  });

  it("honours a header in a different column order", () => {
    const [row] = parseReviewPaste("review\tproduct\tname\tdate\trating\nNice\tcerluten\tJo K.\t2026-12-14\t5", products);
    expect(row).toMatchObject({ productId: "cerluten", text: "Nice", rating: 5, firstName: "Jo", lastInitial: "K" });
  });

  it("flags rows it cannot place instead of guessing", () => {
    const rows = parseReviewPaste(
      [
        "Revilab 05\tRoman S.\t5\t2026-12-14\tHi",
        "Cerluten\tJo K.\t6\t2026-12-14\tHi",
        "Cerluten\t\t5\t2026-12-14\tHi",
        "Cerluten\tJo K.\t5\tDec 14\tHi",
      ].join("\n"),
      products,
    );
    expect(rows.map((r) => r.error)).toEqual([
      expect.stringContaining("No product matches"),
      expect.stringContaining("Rating"),
      expect.stringContaining("Name"),
      expect.stringContaining("Date"),
    ]);
  });

  it("splits and normalises helpers", () => {
    expect(splitDelimited('a,"b,c",d\n\ne,f', ",")).toEqual([["a", "b,c", "d"], ["e", "f"]]);
    expect(normalizeImportDate("2026-12-14")).toBe("2026-12-14");
    expect(normalizeImportDate("1/2/2026")).toBe("2026-01-02");
    expect(normalizeImportDate("tomorrow")).toBeNull();
  });
});
