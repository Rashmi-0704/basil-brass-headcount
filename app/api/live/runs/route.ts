import { getRun, recentRunIds, runSummaries } from "@/lib/live/store.ts";
import { persist } from "@/lib/live/live.ts";
import { runSummary, type RunSummary } from "@/lib/live/view.ts";
import { json } from "@/lib/live/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Events list: read the small summary index (one record); open full runs only for any not yet indexed.
export async function GET() {
  try {
    const [ids, idx] = await Promise.all([recentRunIds(), runSummaries<RunSummary>()]);
    const runs: RunSummary[] = [];
    for (const id of ids) {
      if (idx[id]) {
        runs.push(idx[id]);
        continue;
      }
      const r = await getRun(id);
      if (!r) continue;
      runs.push(runSummary(r));
      await persist(r); // index it for next time
    }
    runs.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return json({ ok: true, runs });
  } catch (e) {
    return json({ ok: false, error: "STORAGE_ERROR", message: e instanceof Error ? e.message : String(e), runs: [] }, 500);
  }
}
