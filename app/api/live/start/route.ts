import { startFromRaw, startFromWorkbook } from "@/lib/live/live.ts";
import type { StartOutcome } from "@/lib/live/live.ts";
import { rawFromJson } from "@/lib/roster.ts";
import { runView } from "@/lib/live/view.ts";
import { fail, json } from "@/lib/live/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 10 * 1024 * 1024;

function respond(out: StartOutcome) {
  if (out.ok) return json({ ok: true, run: runView(out.run), sent: out.sent, failed: out.failed });
  return json(out, out.error === "STORAGE_NOT_CONNECTED" ? 503 : 400);
}

// Start a live run: validate the guest list and email the invitations for real.
export async function POST(req: Request) {
  try {
    const ct = (req.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData().catch(() => null);
      if (!form) return fail(400, "NO_FILE", "Could not read the upload.");
      let file: File | null = null;
      for (const [, v] of form.entries()) if (typeof v !== "string" && v.size > 0 && !file) file = v as File;
      if (!file) return fail(400, "NO_FILE", "No file was uploaded. Attach the event's .xlsx file.");
      if (file.size > MAX_BYTES) return fail(400, "FILE_TOO_LARGE", "The file is larger than 10 MB.");
      return respond(await startFromWorkbook(new Uint8Array(await file.arrayBuffer())));
    }
    if (ct.includes("json")) {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object") return fail(400, "BAD_JSON", "Send {guests, event} as JSON or upload an .xlsx file.");
      return respond(await startFromRaw(rawFromJson(body)));
    }
    const buf = new Uint8Array(await req.arrayBuffer());
    if (!buf.byteLength) return fail(400, "NO_FILE", "No file was sent.");
    if (buf.byteLength > MAX_BYTES) return fail(400, "FILE_TOO_LARGE", "The file is larger than 10 MB.");
    return respond(await startFromWorkbook(buf));
  } catch (e) {
    console.error("live start failed", e);
    return fail(500, "INTERNAL_ERROR", "Something went wrong starting the live run. Nothing was sent to guests.");
  }
}
