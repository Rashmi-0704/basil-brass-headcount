import { getRun } from "@/lib/live/store.ts";
import { runView } from "@/lib/live/view.ts";
import { fail, json } from "@/lib/live/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const run = await getRun(id);
  if (!run) return fail(404, "NOT_FOUND", "No live run with that id.");
  return json({ ok: true, run: runView(run) });
}
