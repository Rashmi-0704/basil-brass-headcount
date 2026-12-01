"use client";

import { useState, type ReactNode, type SVGProps } from "react";
import type { Email, RosterIssue } from "@/lib/types.ts";

// ---------------------------------------------------------------------------
// Icons (inline, stroke-based, inherit currentColor)
// ---------------------------------------------------------------------------
type IconProps = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 18): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
});
export const Icon = {
  Upload: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M12 16V4" /><path d="m6 10 6-6 6 6" /><path d="M4 20h16" /></svg>
  ),
  File: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h6" /></svg>
  ),
  Mail: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
  ),
  Bell: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
  ),
  Sparkle: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><path d="m6 6 2 2M16 16l2 2M6 18l2-2M16 8l2-2" /></svg>
  ),
  Chair: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M7 3h10v8H7z" /><path d="M5 11h14v3H5z" /><path d="M7 14v7M17 14v7" /></svg>
  ),
  Check: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="m5 12 5 5L20 7" /></svg>
  ),
  Alert: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M12 3 2 21h20z" /><path d="M12 10v5M12 18h.01" /></svg>
  ),
  X: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>
  ),
  Copy: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></svg>
  ),
  Download: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M12 4v12" /><path d="m6 10 6 6 6-6" /><path d="M4 20h16" /></svg>
  ),
  Play: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M7 4v16l13-8z" /></svg>
  ),
  Plus: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M12 5v14M5 12h14" /></svg>
  ),
  Chevron: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="m9 6 6 6-6 6" /></svg>
  ),
  Search: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
  ),
  Crown: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="m3 7 4 4 5-7 5 7 4-4-2 12H5z" /></svg>
  ),
  Shield: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /><path d="m9 12 2 2 4-4" /></svg>
  ),
  Code: ({ size, ...p }: IconProps) => (
    <svg {...base(size)} {...p}><path d="m8 7-5 5 5 5M16 7l5 5-5 5" /></svg>
  ),
  Github: ({ size = 18, ...p }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
      <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.9 1.3 1.9 1.3 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5" />
    </svg>
  ),
};

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="bb-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b7048" />
          <stop offset="1" stopColor="#1f4229" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#bb-g)" />
      <path d="M19 45c0-15 11-26 26-26-1 15-11 26-26 26z" fill="#d6ad55" />
      <path d="M19 45l15-15" stroke="#1f4229" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`btn btn-sm btn-ghost ${done ? "is-done" : ""}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          /* clipboard unavailable */
        }
      }}
    >
      {done ? <Icon.Check size={15} /> : <Icon.Copy size={15} />}
      {done ? "Copied" : label}
    </button>
  );
}

export const STATUS_LABEL: Record<string, string> = {
  ATTENDING: "Attending",
  DECLINED: "Declined",
  WAITLISTED: "Waitlisted",
  NO_REPLY: "No reply",
};

export function StatusPill({ status }: { status: string }) {
  return <span className={`pill pill-${status}`}>{STATUS_LABEL[status] ?? status}</span>;
}

export function IssueList({ items, tone = "bad" }: { items: RosterIssue[]; tone?: "bad" | "warn" }) {
  return (
    <ul className={`issues issues-${tone}`}>
      {items.map((e, i) => (
        <li key={i}>
          <code>{e.code}</code>
          <span>{e.message}</span>
        </li>
      ))}
    </ul>
  );
}

const TYPE_LABEL: Record<string, string> = {
  invite: "Invitation",
  reminder: "Reminder",
  clarification: "Clarification",
  confirmation: "Confirmation",
  waitlist: "Waitlist",
  escalation: "Escalation",
  final_headcount: "Final headcount",
  roster_problem: "Guest list problem",
  headcount_update: "Updated headcount",
  promotion: "Promoted from waitlist",
};
export const typeLabel = (t: string) => TYPE_LABEL[t] ?? t;

export function MailCard({ email, tone = "default", title }: { email: Email; tone?: "default" | "danger" | "primary"; title?: ReactNode }) {
  return (
    <article className={`mail mail-${tone}`}>
      <header className="mail-head">
        <div className="mail-dots" aria-hidden>
          <i /> <i /> <i />
        </div>
        <span className="mail-kind">{title ?? typeLabel(email.type)}</span>
        <CopyButton text={`Subject: ${email.subject}\n\n${email.body}`} />
      </header>
      <dl className="mail-meta">
        <div>
          <dt>To</dt>
          <dd>{email.to}</dd>
        </div>
        <div>
          <dt>Subject</dt>
          <dd className="mono strong">{email.subject}</dd>
        </div>
        <div>
          <dt>Sent</dt>
          <dd>minute {Number.isInteger(email.minute) ? email.minute : email.minute.toFixed(1)}</dd>
        </div>
      </dl>
      <pre className="mail-body">{email.body}</pre>
    </article>
  );
}

export function SectionTitle({ eyebrow, title, sub }: { eyebrow: string; title: ReactNode; sub?: ReactNode }) {
  return (
    <div className="section-title">
      <span className="eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}
