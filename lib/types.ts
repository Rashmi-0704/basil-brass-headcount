// Shared types for the Basil & Brass headcount engine.
// Plain TypeScript (no runtime deps) so Node can run it with --experimental-strip-types.

export interface Guest {
  guest_id: string;
  name: string;
  email: string;
  vip: boolean;
  /** 1-based row number in the Guests sheet (for messages). */
  row?: number;
}

export interface EventInfo {
  event_id: string;
  event_name: string;
  venue_capacity: number;
  host_email: string;
  reminder_gap_minutes: number;
  rsvp_window_minutes: number;
}

export interface Reply {
  guest_id: string;
  /** Minutes after the first email (minute 0 = upload). */
  minute: number;
  text: string;
  /** Original order (row order) - tie-breaker for replies at the same minute. */
  order: number;
}

export type Intent = "attending" | "declined" | "unclear" | "opt_out";

export interface Interpretation {
  intent: Intent;
  /** EXTRA people the guest brings (0 unless attending). */
  plus_ones: number;
  /** One entry per person with a need, normalised labels. */
  dietary: string[];
  do_not_contact: boolean;
  reason: string;
}

export type EmailType =
  | "invite"
  | "reminder"
  | "clarification"
  | "confirmation"
  | "waitlist"
  | "escalation"
  | "final_headcount"
  | "roster_problem"
  | "headcount_update"
  | "promotion";

export interface Email {
  minute: number;
  /** ISO timestamp on the virtual clock (upload time + minute). */
  at: string;
  to: string;
  subject: string;
  body: string;
  type: EmailType;
  guest_id?: string;
}

export interface RosterIssue {
  code: string;
  message: string;
  sheet?: string;
  row?: number;
}

export type GuestStatus = "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY";

export interface ReplyRecord {
  minute: number;
  text: string;
  intent: Intent | "ignored";
  plus_ones: number;
  dietary: string[];
  do_not_contact: boolean;
  reason: string;
  /** e.g. "after window - ignored", "already declined - ignored" */
  handling?: string;
}

export interface GuestResult {
  guest_id: string;
  name: string;
  email: string;
  vip: boolean;
  status: GuestStatus;
  seats: number;
  plus_ones: number;
  dietary: string[];
  note: string;
  reminders_sent: number;
  clarification_sent: boolean;
  do_not_contact: boolean;
  replies: ReplyRecord[];
}

export interface FinalHeadcount {
  subject: string;
  to: string;
  body: string;
  lines: string[];
  total_headcount: number;
  dietary: Record<string, number>;
}

export interface Summary {
  capacity: number;
  total_headcount: number;
  seats_left: number;
  attending: number;
  declined: number;
  waitlisted: number;
  no_reply: number;
  vip_escalations: number;
  emails_sent: number;
}

export interface Roster {
  guests: Guest[];
  event: EventInfo;
  replies: Reply[];
}

export type Parser = "gemini" | "rules";

export interface SimulationResult {
  ok: true;
  event: EventInfo;
  guests: GuestResult[];
  emails: Email[];
  escalations: Email[];
  final_headcount: FinalHeadcount;
  final_headcount_text: string;
  summary: Summary;
  warnings: RosterIssue[];
  parser: Parser;
  model: string | null;
  parser_note?: string;
  started_at: string;
  closes_at: string;
}

export interface FailureResult {
  ok: false;
  error: "INVALID_ROSTER";
  message: string;
  errors: RosterIssue[];
  warnings: RosterIssue[];
  host_notification: Email | null;
  emails: Email[];
  guests_emailed: 0;
}

export type RunResult = SimulationResult | FailureResult;
