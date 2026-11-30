// Reading and validating the event workbook (or the equivalent JSON).
import ExcelJS from "exceljs";
import type { EventInfo, Guest, Reply, Roster, RosterIssue } from "./types.ts";

export type RawRow = Record<string, unknown> & { __row?: number };

export interface RawRoster {
  guests: RawRow[] | null;
  event: RawRow[] | null;
  replies: RawRow[] | null;
  /** Names of the sheets that were matched (for messages). */
  sheetNames?: { guests?: string; event?: string; replies?: string };
}

export interface ValidationResult {
  ok: boolean;
  roster: Roster | null;
  errors: RosterIssue[];
  warnings: RosterIssue[];
  host_email: string | null;
  event_id: string | null;
}

const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/;

export function isValidEmail(s: string): boolean {
  return EMAIL_RE.test(s);
}

// ---------------------------------------------------------------------------
// Cell + header normalisation
// ---------------------------------------------------------------------------

/** Turn any exceljs cell value (rich text, hyperlink, formula, date...) into a plain value. */
export function normaliseCell(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") {
    const t = v.replace(/ /g, " ").trim();
    return t === "" ? null : t;
  }
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) {
      return normaliseCell((o.richText as Array<{ text?: string }>).map((p) => p?.text ?? "").join(""));
    }
    if ("formula" in o || "sharedFormula" in o || "result" in o) {
      return normaliseCell(o.result);
    }
    if ("hyperlink" in o || "text" in o) {
      const text = normaliseCell(o.text);
      if (text !== null && text !== "") return text;
      const link = typeof o.hyperlink === "string" ? o.hyperlink.replace(/^mailto:/i, "") : null;
      return normaliseCell(link);
    }
    if ("error" in o) return null;
  }
  return normaliseCell(String(v));
}

const HEADER_ALIASES: Record<string, string> = {
  id: "guest_id",
  guestid: "guest_id",
  guest: "guest_id",
  guest_name: "name",
  full_name: "name",
  e_mail: "email",
  email_address: "email",
  guest_email: "email",
  is_vip: "vip",
  eventid: "event_id",
  event: "event_name",
  name_of_event: "event_name",
  capacity: "venue_capacity",
  host: "host_email",
  hostemail: "host_email",
  host_e_mail: "host_email",
  reminder_gap: "reminder_gap_minutes",
  reminder_gap_mins: "reminder_gap_minutes",
  rsvp_window: "rsvp_window_minutes",
  rsvp_window_mins: "rsvp_window_minutes",
  minute: "minutes_after_start",
  minutes: "minutes_after_start",
  minute_after_start: "minutes_after_start",
  reply_text: "reply",
  response: "reply",
  text: "reply",
  message: "reply",
};

export function normaliseHeader(h: unknown): string {
  const s = String(normaliseCell(h) ?? "")
    .toLowerCase()
    .trim()
    .replace(/[\s\-./]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  return HEADER_ALIASES[s] ?? s;
}

function str(v: unknown): string {
  const n = normaliseCell(v);
  if (n === null) return "";
  if (typeof n === "number") return Number.isInteger(n) ? String(n) : String(n);
  return String(n).trim();
}

function num(v: unknown): number | null {
  const n = normaliseCell(v);
  if (n === null) return null;
  if (typeof n === "number") return n;
  if (typeof n === "boolean") return null;
  const cleaned = n.replace(/,/g, "").trim();
  if (!/^[-+]?\d*\.?\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** Lower-case keys of a JSON object row, same as sheet headers. */
export function normaliseObjectRow(o: unknown, row?: number): RawRow {
  const out: RawRow = {};
  if (o && typeof o === "object" && !Array.isArray(o)) {
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      const key = normaliseHeader(k);
      if (key) out[key] = normaliseCell(v);
    }
  }
  if (row !== undefined) out.__row = row;
  return out;
}

function isBlankRow(r: RawRow): boolean {
  return Object.entries(r).every(([k, v]) => k === "__row" || v === null || v === undefined || v === "");
}

// ---------------------------------------------------------------------------
// Workbook reading
// ---------------------------------------------------------------------------

interface SheetData {
  name: string;
  headers: string[];
  rows: RawRow[];
}

function sheetToRows(ws: ExcelJS.Worksheet): SheetData {
  const all: { row: number; values: unknown[] }[] = [];
  ws.eachRow({ includeEmpty: false }, (r, rowNumber) => {
    const vals = Array.isArray(r.values) ? (r.values as unknown[]).slice(1) : [];
    all.push({ row: rowNumber, values: vals });
  });
  // header = first row with at least one non-empty cell
  const headerIdx = all.findIndex((r) => r.values.some((v) => normaliseCell(v) !== null));
  if (headerIdx === -1) return { name: ws.name, headers: [], rows: [] };
  const headers = all[headerIdx].values.map(normaliseHeader);
  const rows: RawRow[] = [];
  for (const r of all.slice(headerIdx + 1)) {
    const obj: RawRow = { __row: r.row };
    headers.forEach((h, i) => {
      if (!h) return;
      const val = normaliseCell(r.values[i]);
      // keep first non-empty value for duplicate headers
      if (obj[h] === undefined || obj[h] === null) obj[h] = val;
    });
    if (!isBlankRow(obj)) rows.push(obj);
  }
  return { name: ws.name, headers, rows };
}

const GUEST_NAMES = ["guests", "guest", "guest_list", "guestlist", "guest list", "invitees", "attendees"];
const EVENT_NAMES = ["event", "events", "event_details", "event details", "details"];
const REPLY_NAMES = ["replies", "reply", "responses", "response", "rsvps", "rsvp"];

function nameKey(s: string) {
  return s.toLowerCase().trim().replace(/\s+/g, " ");
}

export async function readWorkbook(
  data: ArrayBuffer | Uint8Array,
): Promise<{ raw: RawRoster | null; errors: RosterIssue[] }> {
  const wb = new ExcelJS.Workbook();
  try {
    const buf = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (buf.byteLength < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
      throw new Error("not a zip/xlsx file");
    }
    // exceljs accepts a Node Buffer / ArrayBuffer
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wb.xlsx.load(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength) as any);
  } catch {
    return {
      raw: null,
      errors: [
        {
          code: "UNREADABLE_FILE",
          message:
            "The uploaded file could not be read as an Excel workbook (.xlsx). Please save it as .xlsx (Excel Workbook) and upload it again.",
        },
      ],
    };
  }

  const sheets: SheetData[] = [];
  wb.eachSheet((ws) => {
    try {
      sheets.push(sheetToRows(ws));
    } catch {
      sheets.push({ name: ws.name, headers: [], rows: [] });
    }
  });

  const used = new Set<SheetData>();
  const byName = (names: string[]) =>
    sheets.find((s) => !used.has(s) && names.includes(nameKey(s.name)));
  const byHeaders = (pred: (h: Set<string>) => boolean) =>
    sheets.find((s) => !used.has(s) && pred(new Set(s.headers)));

  const take = (s: SheetData | undefined) => {
    if (s) used.add(s);
    return s;
  };

  const guests = take(byName(GUEST_NAMES));
  const event = take(byName(EVENT_NAMES));
  const replies = take(byName(REPLY_NAMES));

  const guestsSheet =
    guests ?? take(byHeaders((h) => h.has("guest_id") && h.has("email") && !h.has("reply") && !h.has("event_id")));
  const eventSheet =
    event ?? take(byHeaders((h) => h.has("event_id") || h.has("host_email") || h.has("rsvp_window_minutes")));
  const repliesSheet = replies ?? take(byHeaders((h) => h.has("guest_id") && h.has("reply")));

  return {
    raw: {
      guests: guestsSheet ? guestsSheet.rows : null,
      event: eventSheet ? eventSheet.rows : null,
      replies: repliesSheet ? repliesSheet.rows : null,
      sheetNames: { guests: guestsSheet?.name, event: eventSheet?.name, replies: repliesSheet?.name },
    },
    errors: [],
  };
}

/** Build a RawRoster from a JSON body `{guests, event, replies?}`. */
export function rawFromJson(body: unknown): RawRoster {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const lower: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(b)) lower[k.toLowerCase()] = v;
  const toRows = (v: unknown, offset = 2): RawRow[] | null => {
    if (v === undefined || v === null) return null;
    const arr = Array.isArray(v) ? v : typeof v === "object" ? [v] : [];
    return arr.map((o, i) => normaliseObjectRow(o, i + offset)).filter((r) => !isBlankRow(r));
  };
  return {
    guests: toRows(lower.guests),
    event: toRows(lower.event ?? lower.events),
    replies: toRows(lower.replies),
    sheetNames: { guests: "Guests", event: "Event", replies: "Replies" },
  };
}

/** Rows for the replies field (from the UI editor / multipart `replies`). */
export function rawRepliesFromJson(v: unknown): RawRow[] {
  if (!Array.isArray(v)) return [];
  return v.map((o, i) => normaliseObjectRow(o, i + 1)).filter((r) => !isBlankRow(r));
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const VIP_YES = new Set(["yes", "y", "true", "1", "vip"]);
const VIP_NO = new Set(["no", "n", "false", "0", ""]);

export function validateRoster(raw: RawRoster): ValidationResult {
  const errors: RosterIssue[] = [];
  const warnings: RosterIssue[] = [];
  const gName = raw.sheetNames?.guests ?? "Guests";
  const eName = raw.sheetNames?.event ?? "Event";
  const rName = raw.sheetNames?.replies ?? "Replies";

  // ----- Event -----
  let host_email: string | null = null;
  let event_id: string | null = null;
  let event: EventInfo | null = null;

  if (!raw.event) {
    errors.push({
      code: "MISSING_EVENT_SHEET",
      message:
        "The workbook has no 'Event' sheet. Add a sheet named Event with one row: event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes.",
      sheet: "Event",
    });
  } else if (raw.event.length === 0) {
    errors.push({
      code: "EMPTY_EVENT_SHEET",
      message: `The '${eName}' sheet has no event row under the headers. Fill in event_id, event_name, venue_capacity, host_email, reminder_gap_minutes and rsvp_window_minutes.`,
      sheet: eName,
    });
  } else {
    if (raw.event.length > 1) {
      warnings.push({
        code: "MULTIPLE_EVENT_ROWS",
        message: `The '${eName}' sheet has ${raw.event.length} rows; only the first one (row ${raw.event[0].__row ?? 2}) is used.`,
        sheet: eName,
      });
    }
    const e = raw.event[0];
    const row = e.__row;
    event_id = str(e.event_id) || null;
    const event_name = str(e.event_name);
    const hostRaw = str(e.host_email).replace(/^mailto:/i, "");
    const capacity = num(e.venue_capacity);
    const gap = num(e.reminder_gap_minutes);
    const windowM = num(e.rsvp_window_minutes);

    if (!event_id) {
      errors.push({ code: "MISSING_EVENT_ID", message: `The event has no event_id (sheet '${eName}', row ${row ?? 2}).`, sheet: eName, row });
    }
    if (!event_name) {
      warnings.push({
        code: "MISSING_EVENT_NAME",
        message: `The event has no event_name; emails will use the event ID${event_id ? ` (${event_id})` : ""} instead.`,
        sheet: eName,
        row,
      });
    }
    if (!hostRaw) {
      errors.push({
        code: "MISSING_HOST_EMAIL",
        message: `The event has no host_email (sheet '${eName}', row ${row ?? 2}), so there is nobody to send the headcount to.`,
        sheet: eName,
        row,
      });
    } else if (!isValidEmail(hostRaw)) {
      errors.push({
        code: "INVALID_HOST_EMAIL",
        message: `The host_email "${hostRaw}" is not a valid email address (sheet '${eName}', row ${row ?? 2}).`,
        sheet: eName,
        row,
      });
    } else {
      host_email = hostRaw;
    }
    if (capacity === null || !Number.isInteger(capacity) || capacity <= 0) {
      errors.push({
        code: "INVALID_CAPACITY",
        message: `venue_capacity must be a whole number greater than 0 (got "${str(e.venue_capacity) || "blank"}").`,
        sheet: eName,
        row,
      });
    }
    if (gap === null || gap <= 0) {
      errors.push({
        code: "INVALID_REMINDER_GAP",
        message: `reminder_gap_minutes must be a number greater than 0 (got "${str(e.reminder_gap_minutes) || "blank"}").`,
        sheet: eName,
        row,
      });
    }
    if (windowM === null || windowM <= 0) {
      errors.push({
        code: "INVALID_RSVP_WINDOW",
        message: `rsvp_window_minutes must be a number greater than 0 (got "${str(e.rsvp_window_minutes) || "blank"}").`,
        sheet: eName,
        row,
      });
    }
    if (gap !== null && windowM !== null && gap > 0 && windowM > 0) {
      if (gap >= windowM) {
        warnings.push({
          code: "NO_REMINDERS_POSSIBLE",
          message: `reminder_gap_minutes (${gap}) is not shorter than rsvp_window_minutes (${windowM}), so no reminders can be sent before the window closes.`,
          sheet: eName,
          row,
        });
      }
      if (windowM > 120) {
        warnings.push({
          code: "WINDOW_OVER_TWO_HOURS",
          message: `The RSVP window is ${windowM} minutes, longer than the two hours the owner expects.`,
          sheet: eName,
          row,
        });
      }
    }
    if (event_id && host_email && capacity !== null && gap !== null && windowM !== null) {
      event = {
        event_id,
        event_name: event_name || event_id,
        venue_capacity: capacity,
        host_email,
        reminder_gap_minutes: gap,
        rsvp_window_minutes: windowM,
      };
    }
  }

  // ----- Guests -----
  const guests: Guest[] = [];
  if (!raw.guests) {
    errors.push({
      code: "MISSING_GUESTS_SHEET",
      message:
        "The workbook has no 'Guests' sheet. Add a sheet named Guests with columns guest_id, name, email, vip.",
      sheet: "Guests",
    });
  } else if (raw.guests.length === 0) {
    errors.push({
      code: "EMPTY_GUEST_LIST",
      message: `The '${gName}' sheet has no guests. Add at least one guest (guest_id, name, email, vip).`,
      sheet: gName,
    });
  } else {
    const seenIds = new Map<string, number | undefined>();
    const seenEmails = new Map<string, string>();
    for (const r of raw.guests) {
      const row = r.__row;
      const id = str(r.guest_id);
      const name = str(r.name);
      const email = str(r.email).replace(/^mailto:/i, "");
      const vipRaw = str(r.vip).toLowerCase();
      const who = id ? `Guest ${id}${name ? ` (${name})` : ""}` : name ? `Guest "${name}"` : `The guest`;
      const where = `sheet '${gName}', row ${row ?? "?"}`;

      if (!id) {
        errors.push({ code: "MISSING_GUEST_ID", message: `${who} on ${where} has no guest_id.`, sheet: gName, row });
      } else if (seenIds.has(id.toUpperCase())) {
        errors.push({
          code: "DUPLICATE_GUEST_ID",
          message: `Guest ID ${id} appears more than once (${where} and row ${seenIds.get(id.toUpperCase()) ?? "?"}).`,
          sheet: gName,
          row,
        });
      } else {
        seenIds.set(id.toUpperCase(), row);
      }
      if (!email) {
        errors.push({ code: "MISSING_GUEST_EMAIL", message: `${who} has no email address (${where}).`, sheet: gName, row });
      } else if (!isValidEmail(email)) {
        errors.push({
          code: "INVALID_GUEST_EMAIL",
          message: `${who} has an invalid email address "${email}" (${where}).`,
          sheet: gName,
          row,
        });
      } else {
        const key = email.toLowerCase();
        if (seenEmails.has(key)) {
          warnings.push({
            code: "DUPLICATE_GUEST_EMAIL",
            message: `${who} shares the email ${email} with guest ${seenEmails.get(key)}; both will be emailed separately.`,
            sheet: gName,
            row,
          });
        } else {
          seenEmails.set(key, id || name || `row ${row}`);
        }
      }
      if (!name && id) {
        warnings.push({ code: "MISSING_GUEST_NAME", message: `Guest ${id} has no name (${where}); emails will use "Guest".`, sheet: gName, row });
      }
      let vip = false;
      if (VIP_YES.has(vipRaw)) vip = true;
      else if (!VIP_NO.has(vipRaw)) {
        warnings.push({
          code: "UNCLEAR_VIP",
          message: `${who} has vip = "${str(r.vip)}" (${where}); expected Yes or No, so they are treated as not VIP.`,
          sheet: gName,
          row,
        });
      }
      guests.push({ guest_id: id, name, email, vip, row });
    }
  }

  // ----- Replies (optional) -----
  const replies: Reply[] = [];
  if (raw.replies && raw.replies.length > 0) {
    const idMap = new Map(guests.filter((g) => g.guest_id).map((g) => [g.guest_id.toUpperCase(), g.guest_id]));
    raw.replies.forEach((r, i) => {
      const row = r.__row;
      const id = str(r.guest_id);
      const text = str(r.reply);
      const minuteRaw = num(r.minutes_after_start);
      const where = `sheet '${rName}', row ${row ?? i + 2}`;
      const canonical = idMap.get(id.toUpperCase());
      if (!canonical) {
        warnings.push({
          code: "REPLY_UNKNOWN_GUEST",
          message: id
            ? `A reply on ${where} is from guest ID "${id}", who is not on the guest list; it was ignored.`
            : `A reply on ${where} has no guest_id; it was ignored.`,
          sheet: rName,
          row,
        });
        return;
      }
      if (!text) {
        warnings.push({ code: "EMPTY_REPLY", message: `The reply from ${canonical} on ${where} is empty; it was ignored.`, sheet: rName, row });
        return;
      }
      let minute = minuteRaw;
      if (minute === null) {
        warnings.push({
          code: "INVALID_REPLY_MINUTE",
          message: `The reply from ${canonical} on ${where} has no valid minutes_after_start ("${str(r.minutes_after_start) || "blank"}"); it was ignored.`,
          sheet: rName,
          row,
        });
        return;
      }
      if (minute < 0) minute = 0;
      replies.push({ guest_id: canonical, minute, text, order: i });
    });
  }

  const ok = errors.length === 0 && event !== null;
  return {
    ok,
    roster: ok ? { guests, event: event as EventInfo, replies } : null,
    errors,
    warnings,
    host_email,
    event_id,
  };
}
