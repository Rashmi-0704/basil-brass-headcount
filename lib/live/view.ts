// What the live dashboard needs about a run, computed on the server.
import { compute, summaryOf, windowMinutes } from "./live.ts";
import type { LiveRun } from "./types.ts";

export const runSummary = summaryOf;

export function runView(run: LiveRun, nowMs = Date.now()) {
  const r = compute(run);
  const sentFor = (gid: string, type: string) => run.sent.filter((s) => s.guest_id === gid && s.type === type && s.ok).length;
  return {
    ...runSummary(run, nowMs),
    event: run.roster.event,
    window_minutes: windowMinutes(run),
    closed_early: run.closed_minute !== null,
    started_at: new Date(run.started_ms).toISOString(),
    sender: run.sender,
    dry_run: run.sent.length > 0 && run.sent.every((s) => s.dry_run),
    warnings: run.warnings,
    guests: r.guests.map((g) => ({
      guest_id: g.guest_id,
      name: g.name,
      email: g.email,
      vip: g.vip,
      status: g.status,
      seats: g.seats,
      plus_ones: g.plus_ones,
      dietary: g.dietary,
      note: g.note,
      do_not_contact: g.do_not_contact,
      reminders_sent: sentFor(g.guest_id, "reminder"),
      clarification_sent: sentFor(g.guest_id, "clarification") > 0,
      replies: run.replies.filter((x) => x.guest_id === g.guest_id),
    })),
    sent: [...run.sent].sort((a, b) => a.sent_at.localeCompare(b.sent_at)),
    log: run.log,
    final_headcount: run.status === "closed" ? r.final_headcount : null,
    preview_headcount: r.final_headcount,
    summary: r.summary,
    parser: r.parser,
    model: r.model,
  };
}
export type RunView = ReturnType<typeof runView>;
export type RunSummary = ReturnType<typeof runSummary>;
