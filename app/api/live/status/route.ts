import { mailConfig, onServerless, storageKind } from "@/lib/live/config.ts";
import { getLastTick } from "@/lib/live/store.ts";
import { aiAvailable } from "@/lib/interpret.ts";
import { json } from "@/lib/live/http.ts";
import { provider, senderAddress } from "@/lib/live/mailer.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Which accounts are connected (shown on the Live page).
export async function GET(req: Request) {
  const mail = mailConfig();
  const kind = storageKind();
  let lastTick: unknown = null;
  let storageError: string | null = null;
  try {
    lastTick = await getLastTick();
  } catch (e) {
    storageError = e instanceof Error ? e.message.slice(0, 200) : String(e);
  }
  const origin = new URL(req.url).origin;
  const p = provider();
  const problems: string[] = [];
  if (!mail) problems.push("Gmail is not connected. Add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel to send invitations and read replies.");
  if (onServerless() && kind === "memory") problems.push("Nothing to save live runs in yet: connecting Gmail also turns on storage.");
  if (storageError) problems.push(`Storage error: ${storageError}`);
  return json({
    sending: { provider: p, from: senderAddress() },
    mail: { connected: !!mail, address: mail?.user ?? null },
    storage: { kind, durable: kind !== "memory" || !onServerless(), error: storageError },
    ai: { gemini: aiAvailable() },
    last_tick: lastTick,
    tick_url: `${origin}/api/live/tick`,
    problems,
  });
}
