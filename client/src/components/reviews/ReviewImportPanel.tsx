import { useMemo, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { products as catalog } from "@/data/products";
import { hasHealthClaim, reviewDisplayName } from "@shared/reviews";
import { parseReviewPaste, type ImportRow } from "@/lib/reviewImport";
import type { ReviewWriteApi } from "@/lib/reviewsAdmin";

const EXAMPLE = "product\tname\trating\tdate\treview\nCerluten\tJane D.\t5\t2026-12-14\tYour customer's words, exactly as sent";

/**
 * Admin → Reviews → Import. Paste rows copied from a spreadsheet (or a CSV):
 * product, name, rating, date, review. Shows what will happen to each row
 * before anything is saved. The server re-validates and stores the text as sent.
 */
export default function ReviewImportPanel({ writeApi, onDone }: { writeApi: ReviewWriteApi; onDone: () => void }) {
  const [raw, setRaw] = useState("");
  const [permission, setPermission] = useState(false);
  const [verified, setVerified] = useState(false);
  const [publish, setPublish] = useState(false);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => parseReviewPaste(raw, catalog), [raw]);
  const statusOf = (r: ImportRow): { ok: boolean; label: string } => {
    if (r.error) return { ok: false, label: r.error };
    if (hasHealthClaim(r.text)) return { ok: false, label: "Left out: health-claim wording" };
    return { ok: true, label: publish ? "Will be published" : "Will be saved (not published)" };
  };
  const importable = rows.filter((r) => statusOf(r).ok);

  const run = async () => {
    setBusy(true);
    try {
      const result = await writeApi.importRows({
        reviews: importable.map(({ productId, firstName, lastInitial, date, rating, text }) => ({
          productId,
          firstName,
          lastInitial,
          date,
          rating,
          text,
        })),
        permission,
        verified,
        publish,
      });
      const skipped = result.rejected.length;
      toast.success(
        "Imported " + result.created + " review" + (result.created === 1 ? "" : "s") +
          (result.duplicates ? ", " + result.duplicates + " already there" : "") +
          (skipped ? ", " + skipped + " skipped" : "")
      );
      if (skipped) toast.error(result.rejected.map((x) => "Row " + (x.index + 1) + ": " + x.error).join("\n"));
      setRaw("");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardContent className="p-6 space-y-4">
        <h2 className="font-semibold">Import reviews</h2>
        <p className="text-sm text-gray-500">
          Paste rows copied from a spreadsheet (or a CSV) with these columns, in this order:{" "}
          <strong>product, name, rating, date, review</strong>. The review text is saved exactly as pasted and can be
          left empty for a stars-only review. Running the same paste twice does not add duplicates.
        </p>
        <div>
          <Label htmlFor="ri-paste">Pasted rows</Label>
          <Textarea
            id="ri-paste"
            rows={6}
            className="mt-1 font-mono text-xs"
            placeholder={EXAMPLE}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
        </div>

        {rows.length > 0 && (
          <div className="overflow-x-auto rounded-md border" data-testid="import-preview">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500">
                <tr>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Stars</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Review</th>
                  <th className="px-3 py-2">What happens</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const s = statusOf(r);
                  return (
                    <tr key={r.line} className="border-t align-top">
                      <td className="px-3 py-2">{catalog.find((p) => p.id === r.productId)?.name ?? "—"}</td>
                      <td className="px-3 py-2">{reviewDisplayName(r.firstName, r.lastInitial)}</td>
                      <td className="px-3 py-2">{r.rating || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.date || "—"}</td>
                      <td className="px-3 py-2 max-w-xs whitespace-pre-wrap">
                        {r.text || <em className="text-gray-400">stars only</em>}
                      </td>
                      <td className={"px-3 py-2 " + (s.ok ? "text-green-700" : "text-red-700")}>{s.label}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2">
            <Switch
              checked={permission}
              onCheckedChange={(v) => {
                setPermission(v);
                if (!v) setPublish(false);
              }}
            />{" "}
            Customers gave permission to publish
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={verified} onCheckedChange={setVerified} /> Verified buyers
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={publish} disabled={!permission} onCheckedChange={setPublish} /> Publish now
          </label>
        </div>
        <Button onClick={run} disabled={busy || importable.length === 0}>
          <Upload className="h-4 w-4 mr-1" /> Import {importable.length} review{importable.length === 1 ? "" : "s"}
        </Button>
      </CardContent>
    </Card>
  );
}
