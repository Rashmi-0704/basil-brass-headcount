"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Email, FailureResult, GuestResult, RosterIssue, SimulationResult } from "@/lib/types.ts";

type ApiError = { ok: false; error: string; message: string; errors?: RosterIssue[]; warnings?: RosterIssue[]; host_notification?: Email | null };
type Result = SimulationResult | FailureResult | ApiError;

interface ReplyRow {
  guest_id: string;
  minute: string;
  text: string;
}

const SAMPLES = [
  { file: "01_official_template_example.xlsx", label: "Official template example", desc: "1 VIP guest, no replies → NO_REPLY + escalation" },
  { file: "02_full_scenario_with_replies.xlsx", label: "Full scenario (10 guests, 8 seats)", desc: "Plus-ones, maybe → clarification, opt-out, VIP priority, waitlist" },
  { file: "03_invalid_missing_event_sheet.xlsx", label: "Invalid: missing Event sheet", desc: "Nothing sent; no host email to notify" },
  { file: "04_invalid_empty_guest_list.xlsx", label: "Invalid: empty guest list", desc: "Host is told, guests get nothing" },
  { file: "05_invalid_guest_without_email.xlsx", label: "Invalid: guest without email", desc: "Names the guest and the row" },
  { file: "06_invalid_no_host_email.xlsx", label: "Invalid: no host email", desc: "Error shown on screen only" },
];

const STATUS_LABEL: Record<string, string> = {
  ATTENDING: "Attending",
  DECLINED: "Declined",
  WAITLISTED: "Waitlisted",
  NO_REPLY: "No reply",
};

function Logo() {
  return (
    <svg className="logo" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#2f5d3a" />
      <path d="M20 44c0-14 10-24 24-24-1 14-10 24-24 24z" fill="#c9a24a" />
      <path d="M20 44l14-14" stroke="#2f5d3a" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn small"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard unavailable */
        }
      }}
    >
      {done ? "Copied ✓" : "Copy"}
    </button>
  );
}

function IssueList({ items }: { items: RosterIssue[] }) {
  return (
    <ul className="issues">
      {items.map((e, i) => (
        <li key={i}>
          <code>{e.code}</code> — {e.message}
        </li>
      ))}
    </ul>
  );
}

function MailCard({ email, className = "" }: { email: Email; className?: string }) {
  return (
    <div className={`card ${className}`}>
      <div className="mailhead">
        <div>
          <div className="subj">{email.subject}</div>
          <div className="to">
            To: {email.to} · minute {email.minute}
          </div>
        </div>
        <CopyButton text={`Subject: ${email.subject}\n\n${email.body}`} />
      </div>
      <pre className="mail">{email.body}</pre>
    </div>
  );
}

function GuestRow({ g }: { g: GuestResult }) {
  return (
    <tr>
      <td>
        <div className="tag">{g.guest_id}</div>
        <div>{g.name || <span className="hint">(no name)</span>}</div>
        <div className="hint">{g.email}</div>
        {g.vip && <span className="pill vip">VIP</span>}
      </td>
      <td>
        <span className={`pill ${g.status}`}>{STATUS_LABEL[g.status]}</span>
      </td>
      <td className="mono">{g.seats}</td>
      <td>{g.dietary.length ? g.dietary.join(", ") : <span className="hint">—</span>}</td>
      <td>
        <div>{g.note}</div>
        <div style={{ marginTop: 4 }}>
          {g.reminders_sent > 0 && <span className="pill flag">{g.reminders_sent} reminder{g.reminders_sent > 1 ? "s" : ""}</span>}
          {g.clarification_sent && <span className="pill flag">clarification sent</span>}
          {g.do_not_contact && <span className="pill flag">do not contact</span>}
        </div>
        {g.replies.map((r, i) => (
          <div className="reply" key={i}>
            <span className="tag">m{r.minute}</span> “{r.text}” →{" "}
            <b>{r.intent === "attending" ? `attending${r.plus_ones ? ` +${r.plus_ones}` : ""}` : r.intent}</b>
            {r.dietary.length > 0 && <> · {r.dietary.join(", ")}</>}
            {r.reason && <div className="ai">{r.reason}</div>}
            {r.handling && <div className="ai">{r.handling}</div>}
          </div>
        ))}
      </td>
    </tr>
  );
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [rows, setRows] = useState<ReplyRow[]>([]);
  const [useEditor, setUseEditor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [origin, setOrigin] = useState("https://your-app.vercel.app");
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOrigin(window.location.origin), []);

  const pick = (f: File | undefined | null) => {
    if (f) {
      setFile(f);
      setResult(null);
    }
  };

  const loadSample = useCallback(async (name: string) => {
    const res = await fetch(`/samples/${name}`);
    const blob = await res.blob();
    pick(new File([blob], name, { type: blob.type }));
  }, []);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (useEditor) {
        const replies = rows
          .filter((r) => r.guest_id.trim() || r.text.trim())
          .map((r) => ({ guest_id: r.guest_id.trim(), minutes_after_start: r.minute === "" ? null : Number(r.minute), reply: r.text }));
        fd.append("replies", JSON.stringify(replies));
      }
      const res = await fetch("/api/process", { method: "POST", body: fd });
      let data: Result;
      try {
        data = (await res.json()) as Result;
      } catch {
        data = { ok: false, error: "BAD_RESPONSE", message: `The server returned HTTP ${res.status} without a JSON body.` };
      }
      setResult(data);
    } catch (e) {
      setResult({ ok: false, error: "NETWORK_ERROR", message: `Could not reach the server: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  };

  const ok = result && result.ok ? (result as SimulationResult) : null;
  const bad = result && !result.ok ? (result as FailureResult | ApiError) : null;
  const finalEmail = ok?.emails.find((e) => e.type === "final_headcount");

  return (
    <main className="wrap">
      <header className="top">
        <Logo />
        <div>
          <h1>Basil &amp; Brass — Headcount</h1>
          <p>Upload the guest list. Get a reliable headcount and dietary summary. Nobody chases guests.</p>
        </div>
      </header>
      <p className="lede">
        The system emails every guest, sends up to two reminders, asks one clarifying question when a reply is unclear, reads free-text
        replies with AI, seats VIPs first within venue capacity, waitlists the rest and sends the host one <b>Final headcount</b> email. The
        whole RSVP window runs instantly on a simulated clock, and every email is shown below. It never contacts the caterer.
      </p>

      <section className="card">
        <h2>1. Upload the event workbook (.xlsx)</h2>
        <div
          className={`drop ${over ? "over" : ""}`}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            pick(e.dataTransfer.files?.[0]);
          }}
        >
          <strong>Drop the .xlsx here, or click to choose</strong>
          <span className="hint">Sheets: Guests (guest_id, name, email, vip) · Event (one row) · optional Replies (guest_id, minutes_after_start, reply)</span>
          {file && <div className="file">📄 {file.name}</div>}
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            hidden
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </div>

        <details className="editor" style={{ marginTop: 16 }}>
          <summary>2. Guest replies (optional) — {useEditor ? `editor: ${rows.length} row${rows.length === 1 ? "" : "s"} replace the Replies sheet` : "using the workbook's Replies sheet"}</summary>
          <p className="hint">
            Type replies as guests would write them. Minute = minutes after the first email. When enabled, these replace any Replies sheet
            in the workbook. With no replies at all, everyone ends up NO_REPLY and silent VIPs are escalated.
          </p>
          <label className="row" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={useEditor} onChange={(e) => setUseEditor(e.target.checked)} style={{ width: "auto" }} />
            Use these replies instead of the workbook&apos;s Replies sheet
          </label>
          <table>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="id">
                    <input
                      placeholder="G001"
                      value={r.guest_id}
                      onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, guest_id: e.target.value } : x)))}
                      aria-label="guest_id"
                    />
                  </td>
                  <td className="min">
                    <input
                      placeholder="min"
                      inputMode="numeric"
                      value={r.minute}
                      onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, minute: e.target.value } : x)))}
                      aria-label="minute"
                    />
                  </td>
                  <td>
                    <input
                      placeholder="Yes, I'll bring my wife. We're both vegetarian."
                      value={r.text}
                      onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                      aria-label="reply"
                    />
                  </td>
                  <td className="x">
                    <button className="btn small" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove row">
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row" style={{ marginTop: 8 }}>
            <button
              className="btn small"
              onClick={() => {
                setUseEditor(true);
                setRows([...rows, { guest_id: "", minute: "", text: "" }]);
              }}
            >
              + Add reply
            </button>
            {rows.length > 0 && (
              <button className="btn small" onClick={() => setRows([])}>
                Clear
              </button>
            )}
          </div>
        </details>

        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn primary" disabled={!file || busy} onClick={run}>
            {busy ? (
              <>
                <span className="spinner" />
                Running the RSVP window…
              </>
            ) : (
              "Run"
            )}
          </button>
          {!file && <span className="hint">Choose a file first, or load a sample below.</span>}
        </div>
      </section>

      <div ref={resultRef} />

      {bad && (
        <>
          <div className="banner bad" role="alert">
            <h3>{bad.error === "INVALID_ROSTER" ? "The guest list has problems — nothing was sent to guests" : `Error: ${bad.error}`}</h3>
            <p>{bad.message}</p>
            {bad.errors && bad.errors.length > 0 && <IssueList items={bad.errors} />}
          </div>
          {bad.warnings && bad.warnings.length > 0 && (
            <div className="banner warn">
              <h3>Also worth checking</h3>
              <IssueList items={bad.warnings} />
            </div>
          )}
          {bad.error === "INVALID_ROSTER" &&
            ("host_notification" in bad && bad.host_notification ? (
              <>
                <h2 style={{ fontSize: 16 }}>Email sent to the host</h2>
                <MailCard email={bad.host_notification} />
              </>
            ) : (
              <div className="card">
                <b>No host notification could be sent</b> — the file has no valid host email, so this screen is the only place the problem is
                reported.
              </div>
            ))}
        </>
      )}

      {ok && (
        <>
          <div className="banner ok">
            <h3>
              {ok.event.event_id} · {ok.event.event_name} — window closed, final headcount sent to {ok.event.host_email}
            </h3>
            <p>
              {ok.summary.emails_sent} emails sent on the simulated clock (minute 0 → {ok.event.rsvp_window_minutes}). Replies read by{" "}
              <b>{ok.parser === "gemini" ? `Google Gemini (${ok.model})` : "keyword rules (fallback)"}</b>.
            </p>
            {ok.parser_note && <p className="hint">{ok.parser_note}</p>}
          </div>

          {ok.warnings.length > 0 && (
            <div className="banner warn">
              <h3>Warnings (processing continued)</h3>
              <IssueList items={ok.warnings} />
            </div>
          )}

          <div className="stats">
            <div className="stat hl">
              <div className="n">{ok.summary.total_headcount}</div>
              <div className="l">Headcount</div>
            </div>
            <div className="stat">
              <div className="n">
                {ok.summary.seats_left}/{ok.summary.capacity}
              </div>
              <div className="l">Seats left</div>
            </div>
            <div className="stat">
              <div className="n">{ok.summary.attending}</div>
              <div className="l">Attending parties</div>
            </div>
            <div className="stat">
              <div className="n">{ok.summary.declined}</div>
              <div className="l">Declined</div>
            </div>
            <div className="stat">
              <div className="n">{ok.summary.waitlisted}</div>
              <div className="l">Waitlisted</div>
            </div>
            <div className="stat">
              <div className="n">{ok.summary.no_reply}</div>
              <div className="l">No reply</div>
            </div>
            <div className="stat">
              <div className="n">{ok.summary.vip_escalations}</div>
              <div className="l">VIP escalations</div>
            </div>
          </div>

          <h2 style={{ fontSize: 16 }}>Final headcount email</h2>
          {finalEmail && <MailCard email={finalEmail} />}

          {ok.escalations.length > 0 && (
            <>
              <h2 style={{ fontSize: 16 }}>Escalations to the host</h2>
              {ok.escalations.map((e, i) => (
                <MailCard key={i} email={e} className="esc" />
              ))}
            </>
          )}

          <section className="card">
            <h2>Guests</h2>
            <div className="tablewrap">
              <table className="guests">
                <thead>
                  <tr>
                    <th>Guest</th>
                    <th>Status</th>
                    <th>Seats</th>
                    <th>Dietary</th>
                    <th>Why / replies → AI reading</th>
                  </tr>
                </thead>
                <tbody>
                  {ok.guests.map((g) => (
                    <GuestRow key={g.guest_id} g={g} />
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <details>
              <summary>Full outbox — {ok.emails.length} emails</summary>
              <div className="outbox" style={{ marginTop: 12 }}>
                {ok.emails.map((e, i) => (
                  <div className="mail" key={i}>
                    <div className="meta">
                      <span>m{e.minute}</span>
                      <span>{e.type}</span>
                      <span>→ {e.to}</span>
                    </div>
                    <div className="meta">
                      <b>{e.subject}</b>
                    </div>
                    <pre>{e.body}</pre>
                  </div>
                ))}
              </div>
            </details>
          </section>
        </>
      )}

      <div className="grid2">
        <section className="card">
          <h2>Sample files</h2>
          <div className="samples">
            {SAMPLES.map((s) => (
              <a
                key={s.file}
                href={`/samples/${s.file}`}
                download
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                    e.preventDefault();
                    loadSample(s.file);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }
                }}
              >
                {s.label}
                <small>{s.desc}</small>
              </a>
            ))}
          </div>
          <p className="hint" style={{ marginTop: 8 }}>
            Click to load a sample into the uploader. Ctrl/⌘-click to download it.
          </p>
        </section>

        <section className="card">
          <h2>API</h2>
          <p className="hint">POST the workbook to the same engine. Valid → 200 with ok:true; invalid → 400 with ok:false and the errors.</p>
          <pre className="mail">{`curl -F file=@event.xlsx ${origin}/api/process

# raw body
curl --data-binary @event.xlsx \\
  -H "Content-Type: application/octet-stream" \\
  ${origin}/api/process

# with replies (replaces the Replies sheet)
curl -F file=@event.xlsx \\
  -F 'replies=[{"guest_id":"G001","minutes_after_start":5,"reply":"Yes, +1, both veg"}]' \\
  ${origin}/api/process`}</pre>
          <p className="hint" style={{ marginTop: 8 }}>
            Also accepts JSON <code>{"{guests, event, replies?}"}</code>. <a href="/api/process">GET /api/process</a> shows full usage.
          </p>
        </section>
      </div>

      <footer>Basil &amp; Brass Events · Pune · talks to guests and the host only — never the caterer.</footer>
    </main>
  );
}
