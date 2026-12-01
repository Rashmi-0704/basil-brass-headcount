import type { EmailType, Interpretation, Parser, Roster, RosterIssue } from "../types.ts";

export interface LiveReply {
  id: string;
  guest_id: string;
  /** Minutes after the invites went out (fractional). */
  minute: number;
  at: string;
  text: string;
  order: number;
  source: "email" | "manual";
  from?: string;
  interp: Interpretation;
  parser: Parser;
  model: string | null;
}

export interface SentRecord {
  key: string;
  type: EmailType;
  guest_id?: string;
  to: string;
  subject: string;
  body: string;
  /** Minute the rules scheduled it for, and when it actually went out. */
  minute: number;
  sent_at: string;
  ok: boolean;
  dry_run: boolean;
  attempts: number;
  error?: string;
}

export interface LiveLogEntry {
  at: string;
  kind: "info" | "reply" | "ignored" | "error";
  text: string;
}

export interface LiveRun {
  id: string;
  /** Short lower-case token used in the reply-to address. */
  tag: string;
  created_at: string;
  started_ms: number;
  roster: Roster;
  warnings: RosterIssue[];
  status: "open" | "closed";
  /** Set when the host closes the window early (minutes after start). */
  closed_minute: number | null;
  replies: LiveReply[];
  sent: SentRecord[];
  seen_message_ids: string[];
  log: LiveLogEntry[];
  sender: string | null;
  /** Host changes after RSVPs closed (cancel a seat, promote from the waitlist), applied in order. */
  adjustments?: HostAdjustment[];
}

export interface HostAdjustment {
  guest_id: string;
  action: "cancel" | "promote";
  at: string;
}
