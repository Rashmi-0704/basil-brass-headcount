import { addReply, advance } from "@/lib/live/live.ts";
import { getRun } from "@/lib/live/store.ts";
import { persist } from "@/lib/live/live.ts";
import { runView } from "@/lib/live/view.ts";
import { fail, json } from "@/lib/live/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Type a reply on behalf of a guest (testing without their inbox). Real replies arrive by email.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const run = await getRun(id);
  if (!run) return fail(404, "NOT_FOUND", "No live run with that id.");
  if (run.status === "closed") return fail(409, "CLOSED", "RSVPs for this event have closed.");
  const body = (await req.json().catch(() => null)) as { guest_id?: string; text?: string } | null;
  if (!body?.guest_id || !body.text?.trim()) return fail(400, "BAD_REQUEST", "Send {guest_id, text}.");
  const reply = await addReply(run, body.guest_id, body.text, new Date(), "manual");
  if (!reply) return fail(400, "UNKNOWN_GUEST", `No guest ${body.guest_id} in this event.`);
  await advance(run);
  await persist(run);
  return json({ ok: true, reply, run: runView(run) });
}
