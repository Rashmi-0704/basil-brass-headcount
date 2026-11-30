import { NextResponse } from "next/server";
import { runJson, runWorkbook } from "@/lib/run.ts";
import { aiAvailable } from "@/lib/interpret.ts";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
  "Access-Control-Max-Age": "86400",
};

const MAX_BYTES = 10 * 1024 * 1024;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: CORS });
}

function err(status: number, error: string, message: string, extra: Record<string, unknown> = {}) {
  return json({ ok: false, error, message, errors: [{ code: error, message }], emails: [], guests_emailed: 0, ...extra }, status);
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export function GET() {
  return json({
    name: "Basil & Brass Events - headcount API",
    endpoint: "POST /api/process",
    ai: aiAvailable() ? "gemini" : "rules (no GEMINI_API_KEY)",
    accepts: {
      multipart: "multipart/form-data with the .xlsx in ANY file field (e.g. file=@event.xlsx). Optional field `replies`: JSON array of {guest_id, minutes_after_start, reply} that replaces the workbook's Replies sheet.",
      raw: "The raw .xlsx bytes as the request body (Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet or application/octet-stream).",
      json: "application/json: {guests: [{guest_id, name, email, vip}], event: {event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes}, replies?: [{guest_id, minutes_after_start, reply}]}",
    },
    workbook: {
      Guests: ["guest_id", "name", "email", "vip"],
      Event: ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"],
      "Replies (optional)": ["guest_id", "minutes_after_start", "reply"],
    },
    responses: {
      "200": "ok: true - final_headcount {subject, body, lines, total_headcount, dietary}, final_headcount_text, escalations, guests, emails (full outbox), summary, warnings, parser, model",
      "400": "ok: false - error INVALID_ROSTER (with errors[], host_notification, guests_emailed: 0), NO_FILE or BAD_JSON",
      "500": "ok: false - INTERNAL_ERROR",
    },
    example: "curl -F file=@event.xlsx https://<this-host>/api/process",
  });
}

export async function POST(req: Request) {
  try {
    const ct = (req.headers.get("content-type") || "").toLowerCase();

    // (a) multipart
    if (ct.includes("multipart/form-data")) {
      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        return err(400, "NO_FILE", "Could not read the multipart form. Send the .xlsx file in a form field, e.g. curl -F file=@event.xlsx.");
      }
      let file: File | null = null;
      let repliesRaw: string | null = null;
      for (const [key, value] of form.entries()) {
        if (typeof value !== "string") {
          if (!file && value.size > 0) file = value as File;
        } else if (key.toLowerCase() === "replies") {
          repliesRaw = value;
        }
      }
      if (!file) {
        return err(400, "NO_FILE", "No file was uploaded. Attach the event's .xlsx file (any form field name works, e.g. file=@event.xlsx).");
      }
      if (file.size > MAX_BYTES) return err(400, "FILE_TOO_LARGE", "The file is larger than 10 MB.");
      let repliesOverride: unknown[] | undefined;
      if (repliesRaw !== null && repliesRaw.trim() !== "") {
        try {
          const parsed = JSON.parse(repliesRaw);
          if (!Array.isArray(parsed)) throw new Error("not an array");
          repliesOverride = parsed;
        } catch {
          return err(400, "BAD_JSON", "The `replies` field must be a JSON array of {guest_id, minutes_after_start, reply}.");
        }
      }
      const buf = new Uint8Array(await file.arrayBuffer());
      const result = await runWorkbook(buf, { repliesOverride });
      return json(result, result.ok ? 200 : 400);
    }

    // (c) JSON
    if (ct.includes("application/json") || ct.includes("+json")) {
      const text = await req.text();
      if (!text.trim()) return err(400, "BAD_JSON", "The request body is empty. Send {guests, event, replies?} or upload an .xlsx file.");
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return err(400, "BAD_JSON", "The request body is not valid JSON.");
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return err(400, "BAD_JSON", "The JSON body must be an object: {guests: [...], event: {...}, replies?: [...]}.");
      }
      const result = await runJson(body);
      return json(result, result.ok ? 200 : 400);
    }

    // (b) raw xlsx body
    const buf = new Uint8Array(await req.arrayBuffer());
    if (buf.byteLength === 0) {
      return err(400, "NO_FILE", "No file was sent. POST the .xlsx as multipart (curl -F file=@event.xlsx) or as the raw request body.");
    }
    if (buf.byteLength > MAX_BYTES) return err(400, "FILE_TOO_LARGE", "The file is larger than 10 MB.");
    // a JSON body sent without a JSON content type
    if (buf[0] === 0x7b /* { */) {
      try {
        const body = JSON.parse(new TextDecoder().decode(buf));
        const result = await runJson(body);
        return json(result, result.ok ? 200 : 400);
      } catch {
        /* fall through to xlsx */
      }
    }
    const result = await runWorkbook(buf);
    return json(result, result.ok ? 200 : 400);
  } catch (e) {
    console.error("process failed", e);
    return err(500, "INTERNAL_ERROR", "Something went wrong while processing the guest list. Nothing was sent to guests.");
  }
}
