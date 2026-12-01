// Live email mode: the same rules engine as the instant mode, driven by the real clock and real replies.
//
// Every tick replays `simulate()` with the replies received so far and the current time. Each email the
// rules schedule at or before "now" that has not been sent yet goes out through Gmail. Because the
// schedule only depends on replies that have already arrived, replaying is safe, and the subjects,
// bodies and Final headcount format are identical to the graded instant mode.
import { buildFinalHeadcount, simulate } from "../engine.ts";
import { interpretReplies } from "../interpret.ts";
import { runRaw } from "../run.ts";
import { readWorkbook, validateRoster } from "../roster.ts";
import type { RawRoster } from "../roster.ts";
import type { Email, FailureResult, Parser, SimulationResult } from "../types.ts";
import { mailConfig, onServerless, storageKind } from "./config.ts";
import { parseReplyTag, replyAddress, sendMail, senderAddress } from "./mailer.ts";
import { activeRuns, backend, getRun, recentRuns, saveRun } from "./store.ts";
import type { LiveLogEntry, LiveReply, LiveRun, SentRecord } from "./types.ts";
import { cleanReply } from "./inbox.ts";
import type { InboundMessage } from "./inbox.ts";

const MAX_ATTEMPTS = 3;
const SEND_BUDGET_MS = 40_000;

const rid = (n: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");

export const minuteNow = (run: LiveRun, nowMs = Date.now()) => Math.max(0, (nowMs - run.started_ms) / 60_000);
export const windowMinutes = (run: LiveRun) => run.closed_minute ?? run.roster.event.rsvp_window_minutes;
export const closesAtMs = (run: LiveRun) => run.started_ms + windowMinutes(run) * 60_000;

function log(run: LiveRun, kind: LiveLogEntry["kind"], text: string, at = new Date()) {
  run.log.push({ at: at.toISOString(), kind, text });
  if (run.log.length > 400) run.log.splice(0, run.log.length - 400);
}

function parserOf(run: LiveRun): { parser: Parser; model: string | null; note?: string } {
  if (!run.replies.length) return { parser: "rules", model: null, note: "No replies yet." };
  const ai = run.replies.filter((r) => r.parser === "gemini");
  if (ai.length === run.replies.length) return { parser: "gemini", model: ai[ai.length - 1].model };
  if (!ai.length) return { parser: "rules", model: null, note: "Replies read with keyword rules (Gemini not available)." };
  return { parser: "gemini", model: ai[ai.length - 1].model, note: `${run.replies.length - ai.length} of ${run.replies.length} replies were read by the keyword-rules fallback.` };
}

/** The small record shown in the events list. */
export function summaryOf(run: LiveRun, nowMs = Date.now()) {
  const r = compute(run);
  return {
    id: run.id,
    event_id: run.roster.event.event_id,
    event_name: run.roster.event.event_name,
    status: run.status,
    guest_count: run.roster.guests.length,
    created_at: run.created_at,
    closes_at: new Date(closesAtMs(run)).toISOString(),
    reply_count: run.replies.length,
    emails_sent: run.sent.filter((s) => s.ok).length,
    headcount: r.summary.total_headcount,
    capacity: r.summary.capacity,
    now_minute: minuteNow(run, nowMs),
  };
}

/** Save the run and its list summary. */
export async function persist(run: LiveRun): Promise<void> {
  await saveRun(run, summaryOf(run));
}

/** What the rules say right now, given the replies received so far (and any host changes after close). */
export function compute(run: LiveRun): SimulationResult {
  return applyAdjustments(run, computeRules(run));
}

/** Host changes after close, applied on top of the rules' result. Emails are not touched here. */
function applyAdjustments(run: LiveRun, r: SimulationResult): SimulationResult {
  const adj = run.adjustments ?? [];
  if (!adj.length) return r;
  const guests = r.guests.map((g) => ({ ...g }));
  const cap = r.summary.capacity;
  for (const a of adj) {
    const g = guests.find((x) => x.guest_id === a.guest_id);
    if (!g) continue;
    const used = guests.reduce((s, x) => s + x.seats, 0);
    if (a.action === "cancel" && g.status === "ATTENDING") {
      g.status = "DECLINED";
      g.seats = 0;
      g.note = "Seat cancelled by the host after RSVPs closed.";
    } else if (a.action === "promote" && g.status === "WAITLISTED" && used + 1 + g.plus_ones <= cap) {
      g.status = "ATTENDING";
      g.seats = 1 + g.plus_ones;
      g.note = `Promoted from the waitlist by the host (party of ${g.seats}).`;
    }
  }
  const f = buildFinalHeadcount(guests);
  const count = (s: string) => guests.filter((x) => x.status === s).length;
  return {
    ...r,
    guests,
    final_headcount: { ...r.final_headcount, body: f.body, lines: f.lines, total_headcount: f.total, dietary: f.dietary },
    final_headcount_text: f.body,
    summary: {
      ...r.summary,
      total_headcount: f.total,
      seats_left: cap - f.total,
      attending: count("ATTENDING"),
      declined: count("DECLINED"),
      waitlisted: count("WAITLISTED"),
      no_reply: count("NO_REPLY"),
    },
  };
}

/**
 * After RSVPs close, the host can cancel a seated guest or promote a waitlisted one (if they fit).
 * Sends the host an updated headcount (same format) and tells a promoted guest their seat is confirmed.
 */
export async function hostAdjust(run: LiveRun, action: "cancel" | "promote", guestId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (run.status !== "closed") return { ok: false, error: "RSVPs must be closed first." };
  const before = compute(run);
  const g = before.guests.find((x) => x.guest_id === guestId);
  if (!g) return { ok: false, error: `No guest ${guestId} in this event.` };
  if (action === "cancel" && g.status !== "ATTENDING") return { ok: false, error: `${guestId} does not have a seat.` };
  if (action === "promote") {
    if (g.status !== "WAITLISTED") return { ok: false, error: `${guestId} is not on the waitlist.` };
    if (1 + g.plus_ones > before.summary.seats_left)
      return { ok: false, error: `${guestId} needs ${1 + g.plus_ones} seats but only ${before.summary.seats_left} are free.` };
  }
  run.adjustments = [...(run.adjustments ?? []), { guest_id: guestId, action, at: new Date().toISOString() }];
  const after = compute(run);
  const ev = run.roster.event;
  const n = run.adjustments.length;
  const record = async (type: SentRecord["type"], to: string, subject: string, body: string, gid?: string, replyTo?: string) => {
    const out = await sendMail({ to, subject, text: body, replyTo });
    run.sent.push({
      key: `${type}|${gid ?? to}|adj${n}`,
      type,
      ...(gid ? { guest_id: gid } : {}),
      to,
      subject,
      body,
      minute: minuteNow(run),
      sent_at: new Date().toISOString(),
      ok: out.ok,
      dry_run: out.dry_run,
      attempts: 1,
      ...(out.error ? { error: out.error } : {}),
    });
    if (!out.ok) log(run, "error", `Could not send "${subject}" to ${to}: ${out.error}`);
  };
  const what = action === "cancel" ? `cancelled ${guestId}'s seat` : `promoted ${guestId} from the waitlist`;
  log(run, "info", `Host ${what}. Headcount is now ${after.summary.total_headcount} of ${after.summary.capacity}.`);
  if (action === "promote" && !g.do_not_contact) {
    await record(
      "promotion",
      g.email,
      `[${ev.event_id}] Good news: you're confirmed for ${ev.event_name}`,
      [
        `Dear ${g.name || "Guest"},`,
        "",
        `A seat has opened up at ${ev.event_name}, and you are now CONFIRMED (${1 + g.plus_ones} seat${g.plus_ones ? "s" : ""}).`,
        "We look forward to seeing you there.",
        "",
        "Basil & Brass Events",
      ].join("\n"),
      g.guest_id,
      replyAddress(run.tag, g.guest_id),
    );
  }
  await record(
    "headcount_update",
    ev.host_email,
    `[${ev.event_id}] Final headcount (updated)`,
    [`Change: the host ${what}.`, "", after.final_headcount.body].join("\n"),
  );
  await persist(run);
  return { ok: true };
}

function computeRules(run: LiveRun): SimulationResult {
  const p = parserOf(run);
  return simulate(
    {
      ...run.roster,
      event: { ...run.roster.event, rsvp_window_minutes: windowMinutes(run) },
      replies: run.replies.map((r) => ({ guest_id: r.guest_id, minute: r.minute, text: r.text, order: r.order })),
    },
    run.replies.map((r) => r.interp),
    { startedAt: new Date(run.started_ms), parser: p.parser, model: p.model, parser_note: p.note, warnings: run.warnings },
  );
}

const keyOf = (e: Email, n: number) => `${e.type}|${e.guest_id ?? e.to}|${e.subject}|${n}`;

function keyed(emails: Email[]): Array<{ key: string; email: Email }> {
  const seen = new Map<string, number>();
  return emails.map((email) => {
    const base = keyOf(email, 0);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return { key: keyOf(email, n), email };
  });
}

/** Send every email that is due and not yet delivered. Closes the run once the window is over and all close emails are out. */
export async function advance(run: LiveRun, nowMs = Date.now()): Promise<{ sent: number; failed: number; result: SimulationResult }> {
  const result = compute(run);
  if (run.status === "closed") return { sent: 0, failed: 0, result };
  const now = minuteNow(run, nowMs);
  const windowOver = now >= windowMinutes(run);
  const bySent = new Map(run.sent.map((s) => [s.key, s]));
  // Reminders and clarifications only make sense before RSVPs close. If the timer did not run in time
  // (no tick while the window was open), they are dropped, never sent after close.
  const stale = (e: Email) => windowOver && (e.type === "reminder" || e.type === "clarification");
  const due = keyed(result.emails).filter(({ key, email }) => {
    if (!windowOver && email.minute > now + 1e-9) return false;
    if (stale(email) && !bySent.get(key)) return false;
    const prev = bySent.get(key);
    return !prev || (!prev.ok && prev.attempts < MAX_ATTEMPTS);
  });

  let sent = 0;
  let failed = 0;
  const started = Date.now();
  // Small batches: fast enough for 100+ guests, gentle on Gmail.
  for (let i = 0; i < due.length; i += 4) {
    if (Date.now() - started > SEND_BUDGET_MS) break; // the next tick continues
    await Promise.all(
      due.slice(i, i + 4).map(async ({ key, email }) => {
        const toGuest = !!email.guest_id && email.to !== run.roster.event.host_email;
        const out = await sendMail({
          to: email.to,
          subject: email.subject,
          text: email.body,
          replyTo: toGuest ? replyAddress(run.tag, email.guest_id!) : undefined,
        });
        const prev = bySent.get(key);
        const rec: SentRecord = {
          key,
          type: email.type,
          guest_id: email.guest_id,
          to: email.to,
          subject: email.subject,
          body: email.body,
          minute: email.minute,
          sent_at: new Date().toISOString(),
          ok: out.ok,
          dry_run: out.dry_run,
          attempts: (prev?.attempts ?? 0) + 1,
          ...(out.error ? { error: out.error } : {}),
        };
        if (prev) run.sent[run.sent.indexOf(prev)] = rec;
        else run.sent.push(rec);
        bySent.set(key, rec);
        if (out.ok) sent++;
        else {
          failed++;
          log(run, "error", `Could not send "${email.subject}" to ${email.to}: ${out.error}`);
        }
      }),
    );
  }

  if (windowOver) {
    const pending = keyed(result.emails).some(({ key, email }) => {
      const s = bySent.get(key);
      if (!s && stale(email)) return false;
      return !s || (!s.ok && s.attempts < MAX_ATTEMPTS);
    });
    if (!pending) {
      run.status = "closed";
      log(run, "info", `RSVP window closed. Final headcount: ${result.summary.total_headcount} of ${result.summary.capacity} seats.`);
    }
  }
  return { sent, failed, result };
}

// ---------------------------------------------------------------------------
// Starting a run

export type StartOutcome =
  | { ok: true; run: LiveRun; result: SimulationResult; sent: number; failed: number }
  | (FailureResult & { host_notified: boolean; host_notify_error?: string })
  | { ok: false; error: "STORAGE_NOT_CONNECTED"; message: string };

export function storageProblem(): string | null {
  if (onServerless() && storageKind() === "memory")
    return "Live mode needs Gmail connected: add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel, then redeploy. Each event is then saved in a hidden label in that Gmail.";
  return null;
}

export async function startFromRaw(raw: RawRoster, nowMs = Date.now()): Promise<StartOutcome> {
  const v = validateRoster(raw);
  if (!v.ok || !v.roster) {
    const f = (await runRaw(raw)) as FailureResult;
    let host_notified = false;
    let host_notify_error: string | undefined;
    if (f.host_notification) {
      const out = await sendMail({ to: f.host_notification.to, subject: f.host_notification.subject, text: f.host_notification.body });
      host_notified = out.ok && !out.dry_run;
      host_notify_error = out.error ?? (out.dry_run ? "Gmail is not connected, so the host email was not actually sent." : undefined);
    }
    return { ...f, host_notified, ...(host_notify_error ? { host_notify_error } : {}) };
  }
  const storage = storageProblem();
  if (storage) return { ok: false, error: "STORAGE_NOT_CONNECTED", message: storage };

  const warnings = [...v.warnings];
  if (v.roster.replies.length)
    warnings.push({
      code: "REPLIES_SHEET_IGNORED",
      message: `The Replies sheet (${v.roster.replies.length} rows) is ignored in live mode: replies come from the guests' real emails.`,
    });
  const run: LiveRun = {
    id: `${v.roster.event.event_id}-${rid(6)}`,
    tag: rid(6),
    created_at: new Date(nowMs).toISOString(),
    started_ms: nowMs,
    roster: { ...v.roster, replies: [] },
    warnings,
    status: "open",
    closed_minute: null,
    replies: [],
    sent: [],
    seen_message_ids: [],
    log: [],
    sender: senderAddress(),
  };
  log(
    run,
    "info",
    `Guest list accepted: ${run.roster.guests.length} guests, ${run.roster.event.venue_capacity} seats. RSVPs close in ${run.roster.event.rsvp_window_minutes} min.`,
  );
  await persist(run); // saved before any email goes out, so a timeout never loses the run
  const out = await advance(run, nowMs);
  await persist(run);
  return { ok: true, run, ...out };
}

export async function startFromWorkbook(data: ArrayBuffer | Uint8Array): Promise<StartOutcome> {
  const { raw, errors } = await readWorkbook(data);
  if (!raw) {
    return {
      ok: false,
      error: "INVALID_ROSTER",
      message: `Nothing was sent to guests. ${errors[0]?.message ?? "The file could not be read."}`,
      errors,
      warnings: [],
      host_notification: null,
      emails: [],
      guests_emailed: 0,
      host_notified: false,
    };
  }
  return startFromRaw(raw);
}

// ---------------------------------------------------------------------------
// Replies

export async function addReply(
  run: LiveRun,
  guestId: string,
  text: string,
  receivedAt: Date,
  source: LiveReply["source"],
  from?: string,
): Promise<LiveReply | null> {
  const guest = run.roster.guests.find((g) => g.guest_id === guestId);
  if (!guest) return null;
  const clean = text.trim();
  if (!clean) {
    log(run, "ignored", `Empty reply from ${guest.guest_id} ignored.`, receivedAt);
    return null;
  }
  const interp = await interpretReplies([clean], run.roster.event.event_name);
  const reply: LiveReply = {
    id: rid(8),
    guest_id: guest.guest_id,
    minute: minuteNow(run, receivedAt.getTime()),
    at: receivedAt.toISOString(),
    text: clean,
    order: run.replies.length,
    source,
    ...(from ? { from } : {}),
    interp: interp.results[0],
    parser: interp.parser,
    model: interp.model,
  };
  run.replies.push(reply);
  const late = reply.minute > windowMinutes(run);
  log(
    run,
    late ? "ignored" : "reply",
    late
      ? `Reply from ${guest.guest_id} arrived after RSVPs closed and was not used: "${clean.slice(0, 120)}"`
      : `Reply from ${guest.guest_id} (${source === "email" ? "email" : "typed in dashboard"}): "${clean.slice(0, 160)}" -> ${reply.interp.intent}${reply.interp.plus_ones ? ` +${reply.interp.plus_ones}` : ""}${reply.interp.dietary.length ? `, ${reply.interp.dietary.join(", ")}` : ""} (${reply.parser})`,
    receivedAt,
  );
  return reply;
}

/** Match an inbound email to a run + guest. Prefers the plus-address tag, then the sender address. */
export function matchInbound(m: InboundMessage, runs: LiveRun[]): { run: LiveRun; guestId: string } | null {
  for (const r of m.recipients) {
    const tag = parseReplyTag(r);
    if (!tag) continue;
    const run = runs.find((x) => x.tag === tag.runTag);
    const guest = run?.roster.guests.find((g) => g.guest_id.toLowerCase().replace(/[^a-z0-9]/g, "") === tag.guestKey);
    if (run && guest) return { run, guestId: guest.guest_id };
  }
  // Mail from the app's own mailbox is the app's own outgoing email (it lands in the same inbox),
  // unless it came back through a tagged reply-to address above.
  const own = (mailConfig()?.user ?? "").toLowerCase();
  if (own && m.from === own) return null;
  const candidates = runs
    .filter((x) => x.roster.guests.some((g) => g.email.toLowerCase() === m.from))
    .sort((a, b) => {
      const sa = m.subject.includes(`[${a.roster.event.event_id}]`) ? 1 : 0;
      const sb = m.subject.includes(`[${b.roster.event.event_id}]`) ? 1 : 0;
      return sb - sa || b.started_ms - a.started_ms;
    });
  const run = candidates[0];
  if (!run) return null;
  const guest = run.roster.guests.find((g) => g.email.toLowerCase() === m.from)!;
  return { run, guestId: guest.guest_id };
}

// ---------------------------------------------------------------------------
// The tick: read the inbox, then advance every open run.

export interface TickSummary {
  at: string;
  active_runs: number;
  inbox: { checked: number; matched: number; error?: string } | null;
  emails_sent: number;
  emails_failed: number;
  closed: string[];
  skipped?: string;
}

export async function tick(
  readInbox: ((since: Date, h: (m: InboundMessage) => Promise<boolean>) => Promise<{ checked: number; accepted: number; error?: string }>) | null,
  nowMs = Date.now(),
): Promise<TickSummary> {
  const runs = await activeRuns();
  // Recently closed runs too, so a late reply is recorded (and marked read) instead of being reprocessed forever.
  const recent = (await recentRuns()).filter((r) => r.status === "closed" && nowMs - r.started_ms < 3 * 864e5);
  const summary: TickSummary = { at: new Date(nowMs).toISOString(), active_runs: runs.length, inbox: null, emails_sent: 0, emails_failed: 0, closed: [] };
  const touched = new Set<LiveRun>();

  if (readInbox && runs.length) {
    const since = new Date(Math.min(...runs.map((r) => r.started_ms)));
    const all = [...runs, ...recent];
    let matched = 0;
    const res = await readInbox(since, async (m) => {
      const hit = matchInbound(m, all);
      if (!hit) return false;
      if (hit.run.seen_message_ids.includes(m.message_id)) return true;
      hit.run.seen_message_ids.push(m.message_id);
      if (hit.run.seen_message_ids.length > 1000) hit.run.seen_message_ids.splice(0, 200);
      await addReply(hit.run, hit.guestId, cleanReply(m.text), m.received_at, "email", m.from);
      touched.add(hit.run);
      matched++;
      return true;
    });
    summary.inbox = { checked: res.checked, matched, ...(res.error ? { error: res.error } : {}) };
    if (res.error) for (const r of runs) log(r, "error", `Could not read the inbox: ${res.error}`);
  }

  for (const run of runs) {
    try {
      const out = await advance(run, nowMs);
      summary.emails_sent += out.sent;
      summary.emails_failed += out.failed;
      if (run.status === "closed") summary.closed.push(run.id);
    } catch (e) {
      log(run, "error", `Tick failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    await persist(run);
    touched.delete(run);
  }
  for (const r of touched) await persist(r);
  return summary;
}

export async function closeNow(run: LiveRun, nowMs = Date.now()) {
  if (run.status === "closed") return advance(run, nowMs);
  run.closed_minute = Math.min(run.roster.event.rsvp_window_minutes, minuteNow(run, nowMs));
  log(run, "info", `Host closed the RSVP window early at minute ${run.closed_minute.toFixed(1)}.`);
  const out = await advance(run, nowMs);
  await persist(run);
  return out;
}

export { getRun, recentRuns, backend };
