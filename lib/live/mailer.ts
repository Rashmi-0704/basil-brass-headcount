// Sends email through Gmail SMTP with an App Password. Without credentials it runs in dry-run mode
// (nothing leaves the server, the email is only recorded). Never throws.
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { mailConfig, resendConfig } from "./config.ts";

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}
export interface SendOutcome {
  ok: boolean;
  dry_run: boolean;
  error?: string;
}

const g = globalThis as unknown as { __bbTransport?: { key: string; t: Transporter } };

function transport(user: string, pass: string): Transporter {
  const key = `${user}:${pass.length}`;
  if (g.__bbTransport?.key === key) return g.__bbTransport.t;
  const t = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    pool: true,
    maxConnections: 3,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  g.__bbTransport = { key, t };
  return t;
}

export type Provider = "resend" | "gmail" | "dry-run";

/** Resend wins when its key is set; otherwise Gmail SMTP; otherwise dry run. */
export function provider(): Provider {
  if (resendConfig()) return "resend";
  if (mailConfig()) return "gmail";
  return "dry-run";
}

/** The From address guests see. */
export function senderAddress(): string | null {
  const r = resendConfig();
  if (r) return r.from;
  return mailConfig()?.user ?? null;
}

async function sendViaResend(key: string, from: string, mail: OutgoingMail): Promise<SendOutcome> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `Basil & Brass Events <${from}>`,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
        headers: { "X-Basil-Brass": "sent" },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) return { ok: true, dry_run: false };
    const body = (await res.json().catch(() => ({}))) as { message?: string; name?: string };
    let msg = `Resend ${res.status}: ${body.message ?? body.name ?? res.statusText}`;
    if (res.status === 403 && /own email|verify a domain|testing emails/i.test(msg))
      msg += " (Without a verified domain, Resend only delivers to your own sign-up address. Verify a domain in Resend and set RESEND_FROM.)";
    if (res.status === 401) msg += " (Check RESEND_API_KEY in Vercel.)";
    return { ok: false, dry_run: false, error: msg.slice(0, 400) };
  } catch (e) {
    return { ok: false, dry_run: false, error: `Resend request failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) };
  }
}

/**
 * Plus-address on the system mailbox that identifies the run and guest, e.g.
 * basilbrass+bb-k3x9q2-g001@gmail.com. Gmail delivers it to the same inbox, and the
 * tag survives even when the guest replies from a different address than the one invited.
 */
export function replyAddress(runTag: string, guestId: string): string | undefined {
  // Replies must land in the Gmail inbox the app reads, whichever service sends.
  const user = mailConfig()?.user;
  if (!user || !user.includes("@")) return undefined;
  const [local, domain] = user.split("@");
  const gid = guestId.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${local.split("+")[0]}+bb-${runTag}-${gid}@${domain}`;
}

export function parseReplyTag(address: string): { runTag: string; guestKey: string } | null {
  const m = /\+bb-([a-z0-9]+)-([a-z0-9]+)@/i.exec(address);
  return m ? { runTag: m[1].toLowerCase(), guestKey: m[2].toLowerCase() } : null;
}

export async function sendMail(mail: OutgoingMail): Promise<SendOutcome> {
  const rs = resendConfig();
  if (rs) return sendViaResend(rs.key, rs.from, mail);
  const cfg = mailConfig();
  if (!cfg) return { ok: true, dry_run: true };
  try {
    await transport(cfg.user, cfg.pass).sendMail({
      from: { name: "Basil & Brass Events", address: cfg.user },
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
      headers: { "X-Basil-Brass": "sent" },
    });
    return { ok: true, dry_run: false };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Make the common Gmail failure understandable for the host.
    const hint = /Invalid login|Username and Password not accepted|535/i.test(msg)
      ? " (Gmail rejected the login: check GMAIL_USER and that GMAIL_APP_PASSWORD is an App Password, not the normal password.)"
      : "";
    return { ok: false, dry_run: false, error: msg.slice(0, 300) + hint };
  }
}
