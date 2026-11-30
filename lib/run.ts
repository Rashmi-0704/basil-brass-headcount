// validate -> interpret -> simulate
import { interpretReplies } from "./interpret.ts";
import { simulate } from "./engine.ts";
import { rawFromJson, rawRepliesFromJson, readWorkbook, validateRoster } from "./roster.ts";
import type { RawRoster } from "./roster.ts";
import type { Email, FailureResult, RosterIssue, RunResult } from "./types.ts";

export interface RunOptions {
  /** Replies that replace the workbook's Replies sheet (from the UI editor / multipart `replies`). */
  repliesOverride?: unknown[];
  startedAt?: Date;
}

function failure(
  errors: RosterIssue[],
  warnings: RosterIssue[],
  hostEmail: string | null,
  eventId: string | null,
  startedAt: Date,
): FailureResult {
  const tag = `[${eventId || "NO-EVENT-ID"}]`;
  const lines = errors.map((e, i) => `${i + 1}. ${e.message}`);
  const host_notification: Email | null = hostEmail
    ? {
        minute: 0,
        at: startedAt.toISOString(),
        to: hostEmail,
        subject: `${tag} Guest list problem - nothing sent to guests`,
        body: [
          "Hello,",
          "",
          `The guest list you uploaded${eventId ? ` for ${eventId}` : ""} could not be processed, so NO emails have been sent to any guest.`,
          "",
          `Please fix the following ${errors.length === 1 ? "problem" : `${errors.length} problems`} and upload the file again:`,
          ...lines,
          ...(warnings.length ? ["", "Also worth checking:", ...warnings.map((w) => `- ${w.message}`)] : []),
          "",
          "Basil & Brass Events RSVP system",
        ].join("\n"),
        type: "roster_problem",
      }
    : null;
  const summary =
    errors.length === 1 ? errors[0].message : `${errors.length} problems found in the guest list. First: ${errors[0]?.message ?? "unknown"}`;
  return {
    ok: false,
    error: "INVALID_ROSTER",
    message: `Nothing was sent to guests. ${summary}`,
    errors,
    warnings,
    host_notification,
    emails: host_notification ? [host_notification] : [],
    guests_emailed: 0,
  };
}

export async function runRaw(raw: RawRoster, opts: RunOptions = {}): Promise<RunResult> {
  const startedAt = opts.startedAt ?? new Date();
  if (opts.repliesOverride !== undefined) {
    raw = { ...raw, replies: rawRepliesFromJson(opts.repliesOverride), sheetNames: { ...raw.sheetNames, replies: "Replies (editor)" } };
  }
  const v = validateRoster(raw);
  if (!v.ok || !v.roster) return failure(v.errors, v.warnings, v.host_email, v.event_id, startedAt);

  const { roster } = v;
  const interp = await interpretReplies(
    roster.replies.map((r) => r.text),
    roster.event.event_name,
  );
  return simulate(roster, interp.results, {
    startedAt,
    parser: interp.parser,
    model: interp.model,
    parser_note: interp.parser_note,
    warnings: v.warnings,
  });
}

export async function runWorkbook(data: ArrayBuffer | Uint8Array, opts: RunOptions = {}): Promise<RunResult> {
  const startedAt = opts.startedAt ?? new Date();
  const { raw, errors } = await readWorkbook(data);
  if (!raw) return failure(errors, [], null, null, startedAt);
  return runRaw(raw, { ...opts, startedAt });
}

export async function runJson(body: unknown, opts: RunOptions = {}): Promise<RunResult> {
  return runRaw(rawFromJson(body), opts);
}
