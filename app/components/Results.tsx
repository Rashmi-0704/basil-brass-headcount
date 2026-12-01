"use client";

import { useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { Email, FailureResult, GuestResult, RosterIssue, SimulationResult } from "@/lib/types.ts";
import { Icon, IssueList, MailCard, StatusPill, typeLabel } from "./ui";
import { SeatMap } from "./SeatMap";
import { failsafe } from "./motion";
import { Timeline } from "./Timeline";
import { AttentionCard } from "./Attention";
import { CateringPlanner } from "./Catering";

export type ApiError = {
  ok: false;
  error: string;
  message: string;
  errors?: RosterIssue[];
  warnings?: RosterIssue[];
  host_notification?: Email | null;
};

function useReveal(deps: unknown[]) {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", (ctx) => {
        gsap.from(".reveal", { y: 28, opacity: 0, duration: 0.7, ease: "power3.out", stagger: 0.08 });
        root.current?.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
          const target = Number(el.dataset.count);
          const o = { v: 0 };
          gsap.to(o, {
            v: target,
            duration: 1.1,
            ease: "power2.out",
            delay: 0.25,
            onUpdate: () => {
              el.textContent = String(Math.round(o.v));
            },
          });
        });
        return failsafe(ctx);
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: deps },
  );
  return root;
}

// ---------------------------------------------------------------------------
// Failure
// ---------------------------------------------------------------------------
export function FailureView({ result }: { result: FailureResult | ApiError }) {
  const root = useReveal([result]);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", (ctx) => {
        gsap.fromTo(".shake", { x: 0 }, { keyframes: { x: [0, -10, 9, -6, 4, 0] }, duration: 0.55, ease: "power1.out", delay: 0.15 });
        return failsafe(ctx);
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [result] },
  );
  const invalid = result.error === "INVALID_ROSTER";
  const host = "host_notification" in result ? result.host_notification : null;
  const errors = result.errors ?? [];
  return (
    <div className="results" ref={root}>
      <div className="banner banner-bad reveal shake" role="alert">
        <div className="banner-icon">
          <Icon.Alert size={22} />
        </div>
        <div>
          <h3>{invalid ? "This guest list can't be used yet — nothing was sent to guests" : "Request problem"}</h3>
          <p>{invalid ? `${errors.length} problem${errors.length === 1 ? "" : "s"} found. Fix ${errors.length === 1 ? "it" : "them"} in the workbook and upload again.` : result.message}</p>
          <div className="chips">
            <span className="chip chip-bad">0 guest emails sent</span>
            {invalid && <span className="chip">{host ? `Host notified at ${host.to}` : "No valid host email to notify"}</span>}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <section className="card reveal">
          <h3 className="card-title">What's wrong</h3>
          {errors.length > 0 ? <IssueList items={errors} /> : <p>{result.message}</p>}
          {result.warnings && result.warnings.length > 0 && (
            <>
              <h4 className="subhead">Also worth checking</h4>
              <IssueList items={result.warnings} tone="warn" />
            </>
          )}
          <p className="muted small" style={{ marginTop: 16 }}>
            Need the expected layout? <a href="/samples/01_official_template_example.xlsx" download>Download the template example</a>.
          </p>
        </section>
        <section className="reveal">
          {invalid && host ? (
            <MailCard email={host} tone="danger" title="Email to the host" />
          ) : (
            <div className="card card-muted">
              <h3 className="card-title">No host notification</h3>
              <p className="muted">
                {invalid
                  ? "The file has no valid host email, so there is nobody to email. This screen (and the API response) is the only place the problem is reported."
                  : "Nothing was processed."}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Success
// ---------------------------------------------------------------------------
const FILTERS = ["ALL", "ATTENDING", "WAITLISTED", "DECLINED", "NO_REPLY"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {
  ALL: "All",
  ATTENDING: "Attending",
  WAITLISTED: "Waitlisted",
  DECLINED: "Declined",
  NO_REPLY: "No reply",
};

export function SuccessView({ result }: { result: SimulationResult }) {
  const root = useReveal([result]);
  const { summary: s, event } = result;
  const finalEmail = result.emails.find((e) => e.type === "final_headcount");

  const stats: { n: number; label: string; tone?: string; suffix?: string }[] = [
    { n: s.total_headcount, label: "Headcount", tone: "primary", suffix: `of ${s.capacity} seats` },
    { n: s.attending, label: "Attending parties", tone: "ok" },
    { n: s.waitlisted, label: "Waitlisted", tone: "warn" },
    { n: s.declined, label: "Declined", tone: "muted" },
    { n: s.no_reply, label: "No reply", tone: "bad" },
    { n: s.vip_escalations, label: "VIP escalations", tone: s.vip_escalations ? "bad" : "muted" },
  ];

  return (
    <div className="results" ref={root}>
      <div className="banner banner-ok reveal">
        <div className="banner-icon">
          <Icon.Check size={22} />
        </div>
        <div>
          <span className="eyebrow">{event.event_id}</span>
          <h3>{event.event_name}: final headcount sent to the host</h3>
          <div className="chips">
            <span className="chip">
              <Icon.Mail size={14} /> {s.emails_sent} emails sent
            </span>
            <span className="chip">
              <Icon.Bell size={14} /> window: {event.rsvp_window_minutes} min · reminders every {event.reminder_gap_minutes} min
            </span>
            <span className={`chip ${result.parser === "gemini" ? "chip-ai" : ""}`}>
              <Icon.Sparkle size={14} /> {result.parser === "gemini" ? `Replies read by Google Gemini · ${result.model}` : "Replies read by keyword rules"}
            </span>
          </div>
          {result.parser_note && <p className="muted small">{result.parser_note}</p>}
        </div>
      </div>

      <div className="stats">
        {stats.map((st) => (
          <div className={`stat stat-${st.tone ?? "muted"} reveal`} key={st.label}>
            <span className="stat-n" data-count={st.n}>
              {st.n}
            </span>
            <span className="stat-l">{st.label}</span>
            {st.suffix && <span className="stat-s">{st.suffix}</span>}
          </div>
        ))}
      </div>

      <AttentionCard result={result} />

      <CateringPlanner
        eventId={event.event_id}
        guests={result.guests}
        capacity={s.capacity}
        total={s.total_headcount}
        dietary={result.final_headcount.dietary}
      />

      {result.warnings.length > 0 && (
        <details className="card card-warn reveal">
          <summary>
            <Icon.Alert size={16} /> {result.warnings.length} warning{result.warnings.length > 1 ? "s" : ""} — processing continued
          </summary>
          <IssueList items={result.warnings} tone="warn" />
        </details>
      )}

      <div className="grid-2 grid-final">
        <section className="reveal">
          {finalEmail && <MailCard email={finalEmail} tone="primary" title="Final headcount → host" />}
        </section>
        <section className="card reveal">
          <h3 className="card-title">
            <Icon.Chair size={18} /> The room
          </h3>
          <SeatMap guests={result.guests} capacity={s.capacity} />
          {Object.keys(result.final_headcount.dietary).length > 0 && (
            <div className="diet">
              <h4 className="subhead">Dietary requirements (seated guests)</h4>
              <div className="diet-row">
                {Object.entries(result.final_headcount.dietary).map(([k, v]) => (
                  <span className="diet-chip" key={k}>
                    {k} <b>{v}</b>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {result.escalations.length > 0 && (
        <section className="reveal">
          <h3 className="block-title">
            <Icon.Crown size={18} /> Silent VIPs escalated to the host
          </h3>
          <div className="grid-2">
            {result.escalations.map((e, i) => (
              <MailCard key={i} email={e} tone="danger" title="Escalation → host" />
            ))}
          </div>
        </section>
      )}

      <section className="card reveal">
        <h3 className="card-title">
          <Icon.Bell size={18} /> What happened, minute by minute
        </h3>
        <Timeline emails={result.emails} guests={result.guests} window={event.rsvp_window_minutes} />
      </section>

      <GuestsCard guests={result.guests} />
      <OutboxCard emails={result.emails} />
    </div>
  );
}

function GuestsCard({ guests }: { guests: GuestResult[] }) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: guests.length };
    for (const g of guests) c[g.status] = (c[g.status] ?? 0) + 1;
    return c;
  }, [guests]);
  const list = guests.filter(
    (g) =>
      (filter === "ALL" || g.status === filter) &&
      (!q || `${g.guest_id} ${g.name} ${g.email}`.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <section className="card reveal">
      <div className="card-head">
        <h3 className="card-title">Guests</h3>
        <label className="search">
          <Icon.Search size={16} />
          <input placeholder="Search name, ID or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search guests" />
        </label>
      </div>
      <div className="tabs" role="tablist">
        {FILTERS.map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            className={`tab ${filter === f ? "is-active" : ""} tab-${f}`}
            onClick={() => setFilter(f)}
            type="button"
          >
            {FILTER_LABEL[f]} <span className="tab-n">{counts[f] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="glist">
        <div className="grow ghead" aria-hidden>
          <span>Guest</span>
          <span>Status</span>
          <span>Seats</span>
          <span>Dietary</span>
          <span>Why</span>
          <span />
        </div>
        {list.length === 0 && <p className="muted small" style={{ padding: 16 }}>No guests match.</p>}
        {list.map((g) => {
          const isOpen = open === g.guest_id;
          return (
            <div className={`gitem ${isOpen ? "is-open" : ""}`} key={g.guest_id}>
              <button type="button" className="grow" onClick={() => setOpen(isOpen ? null : g.guest_id)} aria-expanded={isOpen}>
                <span className="g-who">
                  <span className="avatar" data-vip={g.vip}>
                    {(g.name || g.guest_id).slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <span className="g-name">
                      {g.name || <span className="muted">(no name)</span>}
                      {g.vip && <span className="pill pill-vip">VIP</span>}
                    </span>
                    <span className="g-sub mono">{g.guest_id} · {g.email}</span>
                  </span>
                </span>
                <span>
                  <StatusPill status={g.status} />
                </span>
                <span className="g-seats mono">{g.seats}</span>
                <span className="g-diet">{g.dietary.length ? g.dietary.join(", ") : <span className="muted">—</span>}</span>
                <span className="g-note">{g.note}</span>
                <span className="g-chev">
                  <Icon.Chevron size={16} />
                </span>
              </button>
              {isOpen && (
                <div className="gdetail">
                  <div className="flags">
                    <span className="flag">{g.reminders_sent} reminder{g.reminders_sent === 1 ? "" : "s"}</span>
                    <span className="flag">{g.clarification_sent ? "Clarification sent" : "No clarification"}</span>
                    {g.do_not_contact && <span className="flag flag-bad">Do not contact</span>}
                    {g.plus_ones > 0 && <span className="flag">+{g.plus_ones} guest{g.plus_ones > 1 ? "s" : ""}</span>}
                  </div>
                  {g.replies.length === 0 ? (
                    <p className="muted small">No replies.</p>
                  ) : (
                    <ol className="replies">
                      {g.replies.map((r, i) => (
                        <li key={i}>
                          <div className="reply-bubble">
                            <span className="muted small">minute {r.minute}</span>
                            <q>{r.text}</q>
                          </div>
                          <div className="reply-read">
                            <Icon.Sparkle size={14} />
                            <div>
                              <b className={`intent intent-${r.intent}`}>{r.intent.replace("_", " ")}</b>
                              {r.plus_ones > 0 && <span> · +{r.plus_ones}</span>}
                              {r.dietary.length > 0 && <span> · {r.dietary.join(", ")}</span>}
                              {r.reason && <div className="muted small">{r.reason}</div>}
                              {r.handling && <div className="small">{r.handling}</div>}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function OutboxCard({ emails }: { emails: Email[] }) {
  const [type, setType] = useState<string>("all");
  const [open, setOpen] = useState(false);
  const types = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of emails) c[e.type] = (c[e.type] ?? 0) + 1;
    return c;
  }, [emails]);
  const list = emails.filter((e) => type === "all" || e.type === type);
  return (
    <section className="card reveal">
      <div className="card-head">
        <h3 className="card-title">
          <Icon.Mail size={18} /> Full outbox <span className="muted">· {emails.length} emails</span>
        </h3>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Hide" : "Show all emails"}
        </button>
      </div>
      <div className="tabs">
        <button type="button" className={`tab ${type === "all" ? "is-active" : ""}`} onClick={() => { setType("all"); setOpen(true); }}>
          All <span className="tab-n">{emails.length}</span>
        </button>
        {Object.entries(types).map(([t, n]) => (
          <button type="button" key={t} className={`tab ${type === t ? "is-active" : ""}`} onClick={() => { setType(t); setOpen(true); }}>
            {typeLabel(t)} <span className="tab-n">{n}</span>
          </button>
        ))}
      </div>
      {open && (
        <div className="outbox">
          {list.map((e, i) => (
            <details className="obx" key={i}>
              <summary>
                <span className="obx-min mono">m{e.minute}</span>
                <span className={`obx-type t-${e.type}`}>{typeLabel(e.type)}</span>
                <span className="obx-subj mono">{e.subject}</span>
                <span className="obx-to muted">{e.to}</span>
              </summary>
              <pre className="mail-body">{e.body}</pre>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
