import { mailConfig, redisConfig, onServerless } from "@/lib/live/config.ts";
import { getLastTick } from "@/lib/live/store.ts";
import { aiAvailable } from "@/lib/interpret.ts";
import { json } from "@/lib/live/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Which accounts are connected (shown on the Live page).
export async function GET(req: Request) {
  const mail = mailConfig();
  const redis = !!redisConfig();
  let lastTick: unknown = null;
  try {
    lastTick = await getLastTick();
  } catch {
    /* storage unreachable */
  }
  const origin = new URL(req.url).origin;
  const problems: string[] = [];
  if (!mail) problems.push("Gmail is not connected: emails are recorded here but not actually sent (dry run).");
  if (onServerless() && !redis) problems.push("Storage is not connected: live runs cannot be saved on Vercel until Upstash Redis is added.");
  return json({
    mail: { connected: !!mail, address: mail?.user ?? null },
    storage: { kind: redis ? "redis" : "memory", durable: redis || !onServerless() },
    ai: { gemini: aiAvailable() },
    last_tick: lastTick,
    tick_url: `${origin}/api/live/tick`,
    problems,
  });
}
