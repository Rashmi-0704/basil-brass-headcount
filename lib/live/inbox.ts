// Reads guest replies from the Gmail inbox over IMAP. Only messages the handler accepts are marked
// as read, so the rest of the mailbox is left alone.
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { AddressObject } from "mailparser";
import { mailConfig } from "./config.ts";

/** Header stamped on every email the app sends (lower-case for mailparser lookups). */
export const APP_HEADER = "x-basil-brass";

export interface InboundMessage {
  uid: number;
  message_id: string;
  from: string;
  recipients: string[];
  subject: string;
  text: string;
  received_at: Date;
}

const addrs = (a: AddressObject | AddressObject[] | undefined): string[] =>
  (Array.isArray(a) ? a : a ? [a] : []).flatMap((x) => x.value.map((v) => (v.address ?? "").toLowerCase())).filter(Boolean);

/** Strip quoted history, signatures and "On ... wrote:" blocks so only the guest's new words remain. */
export function cleanReply(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const t = l.trim();
    // "On <date>, <name> wrote:" (Gmail / Apple Mail), sometimes wrapped over up to 3 lines.
    if (/^On\s.+/i.test(t) && [t, lines[i + 1] ?? "", lines[i + 2] ?? ""].some((x) => /\bwrote:\s*$/i.test(x.trim()))) break;
    if (/^-{2,}\s*(Original Message|Forwarded message)/i.test(t)) break;
    if (/^(From|Sent|De|Von):\s/i.test(t) && out.length > 0) break;
    if (/^_{5,}$/.test(t)) break;
    if (t === "--" || t === "-- ") break;
    if (/^Sent from my (iPhone|iPad|Android|phone|mobile)/i.test(t)) break;
    if (/^Get Outlook for/i.test(t)) break;
    if (t.startsWith(">")) continue;
    out.push(l);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 2000);
}

export interface InboxOutcome {
  checked: number;
  accepted: number;
  error?: string;
}

/**
 * Fetch unread messages received since `since` and pass each to `handler`.
 * Messages for which the handler returns true are marked as read.
 */
export async function processInbox(since: Date, handler: (m: InboundMessage) => Promise<boolean>): Promise<InboxOutcome> {
  const cfg = mailConfig();
  if (!cfg) return { checked: 0, accepted: 0 };
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: cfg.user, pass: cfg.pass },
    logger: false,
    socketTimeout: 30_000,
  });
  client.on("error", () => {
    /* reported through the try/catch below; never crash the function */
  });
  let checked = 0;
  let accepted = 0;
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      // IMAP SINCE has day granularity; exact filtering happens below.
      const uids = (await client.search({ seen: false, since: new Date(since.getTime() - 864e5) }, { uid: true })) || [];
      const done: number[] = [];
      for (const uid of uids.slice(-200)) {
        const msg = await client.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const received = msg.internalDate ? new Date(msg.internalDate) : new Date();
        if (received.getTime() < since.getTime() - 60_000) continue;
        const p = await simpleParser(msg.source);
        // Emails this app sent land in the same inbox when the guests are the sender's own addresses.
        // They are never replies: skip them and leave them unread.
        if (p.headers.get(APP_HEADER)) continue;
        checked++;
        const headerList = ["delivered-to", "x-original-to", "envelope-to"].flatMap((h) => {
          const v = p.headers.get(h);
          return (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(typeof x === "object" && x && "text" in x ? (x as { text: string }).text : x).toLowerCase());
        });
        const m: InboundMessage = {
          uid,
          message_id: p.messageId || `uid-${uid}-${received.getTime()}`,
          from: addrs(p.from)[0] ?? "",
          recipients: [...new Set([...addrs(p.to), ...addrs(p.cc), ...headerList])],
          subject: p.subject ?? "",
          text: cleanReply(p.text ?? (typeof p.html === "string" ? p.html.replace(/<[^>]+>/g, " ") : "")),
          received_at: received,
        };
        try {
          if (await handler(m)) {
            done.push(uid);
            accepted++;
          }
        } catch {
          // a single bad message must not stop the others
        }
      }
      if (done.length) await client.messageFlagsAdd(done.map(String).join(","), ["\Seen"], { uid: true });
    } finally {
      lock.release();
    }
    await client.logout();
    return { checked, accepted };
  } catch (e) {
    try {
      await client.logout();
    } catch {
      /* ignore */
    }
    const msg = e instanceof Error ? e.message : String(e);
    return { checked, accepted, error: msg.slice(0, 300) };
  }
}
