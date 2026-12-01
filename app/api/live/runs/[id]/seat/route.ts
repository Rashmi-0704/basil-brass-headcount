import { hostAdjust } from "@/lib/live/live.ts";
import { getRun } from "@/lib/live/store.ts";
import { runView } from "@/lib/live/view.ts";
import { fail, json } from "@/lib/live/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// After RSVPs close: {guest_id, action: "cancel" | "promote"}. Sends the host an updated headcount.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const run = await getRun(id);
  if (!run) return fail(404, "NOT_FOUND", "No live run with that id.");
  const body = (await req.json().catch(() => null)) as { guest_id?: string; action?: string } | null;
  if (!body?.guest_id || (body.action !== "cancel" && body.action !== "promote")) return fail(400, "BAD_REQUEST", 'Send {guest_id, action: "cancel" | "promote"}.');
  const out = await hostAdjust(run, body.action, body.guest_id);
  if (!out.ok) return fail(409, "NOT_ALLOWED", out.error);
  return json({ ok: true, run: runView(run) });
}
