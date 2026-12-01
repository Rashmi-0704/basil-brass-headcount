import { recentRuns } from "@/lib/live/store.ts";
import { runSummary } from "@/lib/live/view.ts";
import { json } from "@/lib/live/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json({ ok: true, runs: (await recentRuns()).map((r) => runSummary(r)) });
  } catch (e) {
    return json({ ok: false, error: "STORAGE_ERROR", message: e instanceof Error ? e.message : String(e), runs: [] }, 500);
  }
}
