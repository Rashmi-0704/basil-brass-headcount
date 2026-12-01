import { tick } from "@/lib/live/live.ts";
import { processInbox } from "@/lib/live/inbox.ts";
import { mailConfig } from "@/lib/live/config.ts";
import { releaseTickLock, setLastTick, takeTickLock } from "@/lib/live/store.ts";
import { json } from "@/lib/live/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called every minute by cron-job.org (and by the dashboard while it is open).
// Reads new replies, sends due reminders and clarifications, and closes windows that have ended.
async function handle() {
  try {
    if (!(await takeTickLock(55))) return json({ ok: true, skipped: "Another check is already running." });
    try {
      const summary = await tick(mailConfig() ? processInbox : null);
      await setLastTick(summary);
      return json({ ok: true, ...summary });
    } finally {
      await releaseTickLock();
    }
  } catch (e) {
    console.error("tick failed", e);
    return json({ ok: false, error: "TICK_FAILED", message: e instanceof Error ? e.message : String(e) }, 500);
  }
}

export const GET = handle;
export const POST = handle;
