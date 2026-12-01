"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RosterIssue } from "@/lib/types.ts";
import type { RunSummary, RunView } from "@/lib/live/view.ts";
import { CopyButton, Icon, IssueList, MailCard, StatusPill } from "../components/ui";
import { Backdrop, SiteFooter, SiteNav } from "../components/SiteNav";
import { CateringPlanner } from "../components/Catering";

interface Status {
  sending: { provider: "resend" | "gmail" | "dry-run"; from: string | null };
  mail: { connected: boolean; address: string | null };
  storage: { kind: "redis" | "postgres" | "gmail" | "memory"; durable: boolean; error?: string | null };
  ai: { gemini: boolean };
  last_tick: { at: string; inbox: { checked: number; matched: number; error?: string } | null; emails_sent: number } | null;
  tick_url: string;
  problems: string[];
}

interface StartError {
  ok: false;
  error: string;
  message: string;
  errors?: RosterIssue[];
  warnings?: RosterIssue[];
  host_notified?: boolean;
  host_notify_error?: string;
  host_notification?: { to: string; subject: string } | null;
}

const POLL_MS = 15_000;

const ago = (iso?: string | null) => {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(iso).toLocaleString();
};
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const TYPE_NAME: Record<string, string> = {
  invite: "Invitation",
  reminder: "Reminder",
  clarification: "Clarification",
  escalation: "Escalation",
  confirmation: "Confirmation",
  waitlist: "Waitlist notice",
  final_headcount: "Final headcount",
  headcount_update: "Updated headcount",
  promotion: "Promoted from waitlist",
  roster_problem: "Guest list problem",
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  return (await r.json()) as T;
}

export default function LivePage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [runsLoaded, setRunsLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [run, setRun] = useState<RunView | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<StartError | null>(null);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const fileInput = useRef<HTMLInputElement>(null);

  const loadStatus = useCallback(async () => setStatus(await api<Status>("/api/live/status")), []);
  const loadRuns = useCallback(async () => {
    const r = await api<{ runs: RunSummary[] }>("/api/live/runs").catch(() => ({ runs: [] as RunSummary[] }));
    setRuns(r.runs ?? []);
    setRunsLoaded(true);
    return r.runs ?? [];
  }, []);
  const loadRun = useCallback(async (id: string) => {
    const r = await api<{ ok: boolean; run?: RunView }>(`/api/live/runs/${encodeURIComponent(id)}`);
    if (r.ok && r.run) setRun(r.run);
  }, []);

  const select = useCallback(
    (id: string | null) => {
      setSelected(id);
      setRun(null);
      const url = new URL(window.location.href);
      if (id) url.searchParams.set("run", id);
      else url.searchParams.delete("run");
      window.history.replaceState(null, "", url);
      if (id) loadRun(id);
    },
    [loadRun],
  );

  // first load
  useEffect(() => {
    loadStatus();
    // A run named in the URL loads straight away, in parallel with the list.
    const fromUrl = new URLSearchParams(window.location.search).get("run");
    if (fromUrl) select(fromUrl);
    loadRuns().then((list) => {
      if (fromUrl) return;
      const pick = list.find((r) => r.status === "open")?.id ?? null;
      if (pick) select(pick);
    });
  }, [loadStatus, loadRuns, select]);

  const checkNow = useCallback(async () => {
    setChecking(true);
    try {
      await api("/api/live/tick", { method: "POST" });
      await Promise.all([loadStatus(), loadRuns(), selected ? loadRun(selected) : null]);
    } finally {
      setChecking(false);
    }
  }, [loadStatus, loadRuns, loadRun, selected]);

  // While an open run is on screen: run the scheduler every 15 s, and tick the countdown every second.
  const open = run?.status === "open";
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") checkNow();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [open, checkNow]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const start = async () => {
    if (!file) return;
    setStarting(true);
    setStartError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await api<{ ok: true; run: RunView } | StartError>("/api/live/start", { method: "POST", body: fd });
      if (r.ok) {
        setFile(null);
        setRun(r.run);
        setSelected(r.run.id);
        const url = new URL(window.location.href);
        url.searchParams.set("run", r.run.id);
        window.history.replaceState(null, "", url);
        loadRuns();
      } else setStartError(r);
    } catch {
      setStartError({ ok: false, error: "NETWORK", message: "Could not reach the server. Try again." });
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="page live-page">
      <Backdrop />
      <SiteNav />

      <main className="wrap live-wrap">
        <header className="live-head">
          <span className="eyebrow">Live email mode</span>
          <h1>Real emails, real replies, real clock.</h1>
          <p className="home-sub live-sub">
            Invitations go out by email, guests reply from their own inbox, and every reminder and the Final headcount are sent on time.
          </p>
        </header>

        <Connections status={status} />

        <div className="live-grid">
          <aside className="live-side">
            <section className="card" id="start">
              <div className="card-title">
                <Icon.Upload size={18} /> Start a live run
              </div>
              <label
                className={`drop live-drop ${file ? "has-file" : ""}`}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  setFile(e.dataTransfer.files?.[0] ?? null);
                  setStartError(null);
                }}
              >
                <input
                  ref={fileInput}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  hidden
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    setStartError(null);
                  }}
                />
                <Icon.File size={22} />
                <span className="strong">{file ? file.name : "Choose the event .xlsx"}</span>
                <span className="muted small">{file ? `${(file.size / 1024).toFixed(1)} KB` : "Guests + Event sheets, same format as instant mode"}</span>
              </label>
              <button className="btn btn-primary btn-block" disabled={!file || starting} onClick={start}>
                {starting ? <span className="spinner" /> : <Icon.Mail size={16} />} {starting ? "Sending invitations…" : "Send invitations"}
              </button>
              <p className="muted small tip">
                Invitations go out as soon as you click. Need a test file? See the <a href="/demo#samples">Demo tab</a>.
              </p>
              {startError && <StartErrorView e={startError} />}
            </section>

            <section className="card">
              <div className="card-head">
                <div className="card-title">
                  <Icon.Bell size={18} /> Live runs
                </div>
                <button className="btn btn-sm" onClick={checkNow} disabled={checking}>
                  {checking ? <span className="spinner" /> : null} Refresh
                </button>
              </div>
              {!runsLoaded ? (
                <p className="muted small loading-line">
                  <span className="spinner" /> Loading your events…
                </p>
              ) : runs.length === 0 ? (
                <p className="muted small">No live runs yet.</p>
              ) : (
                <ul className="run-list">
                  {runs.map((r) => (
                    <li key={r.id}>
                      <button className={`run-item ${selected === r.id ? "is-active" : ""}`} onClick={() => select(r.id)}>
                        <span className={`dot ${r.status === "open" ? "dot-live" : "dot-done"}`} />
                        <span className="run-item-main">
                          <b>
                            {r.event_id} · {r.event_name}
                          </b>
                          <small className="muted">
                            {r.status === "open" ? `closes ${clock(r.closes_at)}` : "closed"} · {r.reply_count} replies · {r.headcount}/{r.capacity} seats
                          </small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>

          <section className="live-main">
            {run ? (
              <RunPanel run={run} now={now} checking={checking} onCheck={checkNow} onChange={setRun} />
            ) : (
              <div className="card empty-run">
                {selected ? (
                  <>
                    <span className="spinner" />
                    <h3>Loading the event…</h3>
                    <p className="muted">Fetching guests, replies and emails.</p>
                  </>
                ) : (
                  <>
                    <Icon.Mail size={28} />
                    <h3>No run selected</h3>
                    <p className="muted">Start a live run, or pick one from the list.</p>
                  </>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

function Row({ ok, warn, title, children }: { ok: boolean; warn?: boolean; title: string; children: React.ReactNode }) {
  return (
    <div className="conn">
      <span className={`dot ${ok ? "dot-ok" : warn ? "dot-warn" : "dot-bad"}`} />
      <div>
        <b>{title}</b>
        <div className="muted small">{children}</div>
      </div>
    </div>
  );
}

function Connections({ status }: { status: Status | null }) {
  if (!status) return <section className="card conn-card skeleton">Checking connections…</section>;
  const t = status.last_tick;
  const tickFresh = !!t && Date.now() - new Date(t.at).getTime() < 3 * 60_000;
  return (
    <section className="card conn-card">
      <div className="card-title">
        <Icon.Shield size={18} /> What&apos;s connected
      </div>
      <div className="conn-grid">
        <Row ok={status.mail.connected} title="Gmail (sends invitations, reads replies)">
          {status.mail.connected ? (
            <>
              Connected as <b>{status.mail.address}</b>
              {status.sending.provider === "resend" && <> · sending through Resend</>}
            </>
          ) : (
            "Not connected yet: emails are shown here but not sent. Add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel."
          )}
        </Row>
        <Row ok={status.storage.kind !== "memory" && !status.storage.error} warn={status.storage.durable} title="Storage (remembers each event)">
          {status.storage.error
            ? `Error: ${status.storage.error}`
            : status.storage.kind === "gmail"
              ? 'In your Gmail, hidden label "Basil-Brass-Data"'
              : status.storage.kind === "postgres"
                ? "Postgres (Neon / Supabase)"
                : status.storage.kind === "redis"
                  ? "Upstash Redis"
                  : status.storage.durable
                    ? "In memory (this computer only)"
                    : "Turns on automatically once Gmail is connected"}
        </Row>
        <Row ok={status.ai.gemini} warn title="Reply reader">
          {status.ai.gemini ? "Google Gemini, with keyword-rules fallback" : "Keyword rules (Gemini key not set)"}
        </Row>
        <Row ok={tickFresh} warn title="Timer (reminders, closing)">
          Runs every 15 s while this page is open (keep it open during an event, or point a free cron job at this URL). Last check {ago(t?.at)}
          {t?.inbox?.error ? ` · inbox error: ${t.inbox.error}` : ""}.
          <span className="tick-url">
            <code>{status.tick_url}</code> <CopyButton text={status.tick_url} label="Copy" />
          </span>
        </Row>
      </div>
    </section>
  );
}

function StartErrorView({ e }: { e: StartError }) {
  return (
    <div className="live-error">
      <b>
        <Icon.Alert size={16} /> {e.error === "INVALID_ROSTER" ? "Nothing was sent to guests" : "Could not start"}
      </b>
      <p className="small">{e.message}</p>
      {e.errors && e.errors.length > 0 && <IssueList items={e.errors} />}
      {e.error === "INVALID_ROSTER" && (
        <p className="muted small">
          {e.host_notified
            ? `The host was emailed: "${e.host_notification?.subject}".`
            : e.host_notification
              ? `Host email prepared ("${e.host_notification.subject}") but not sent${e.host_notify_error ? `: ${e.host_notify_error}` : "."}`
              : "There is no valid host email, so the problem is shown here only."}
        </p>
      )}
    </div>
  );
}

function RunPanel({
  run,
  now,
  checking,
  onCheck,
  onChange,
}: {
  run: RunView;
  now: number;
  checking: boolean;
  onCheck: () => void;
  onChange: (r: RunView) => void;
}) {
  const startMs = new Date(run.started_at).getTime();
  const endMs = new Date(run.closes_at).getTime();
  const pct = Math.min(100, Math.max(0, ((now - startMs) / (endMs - startMs)) * 100));
  const left = endMs - now;
  const [guestId, setGuestId] = useState(run.guests[0]?.guest_id ?? "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"reply" | "close" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const final = [...run.sent].reverse().find((s) => (s.type === "final_headcount" || s.type === "headcount_update") && s.ok);
  const [seatBusy, setSeatBusy] = useState<string | null>(null);

  const seat = async (guest_id: string, action: "cancel" | "promote") => {
    const g = run.guests.find((x) => x.guest_id === guest_id);
    const q =
      action === "cancel"
        ? `Cancel ${g?.name || guest_id}'s seat? The host gets an updated headcount email.`
        : `Promote ${g?.name || guest_id} from the waitlist? They get a confirmation email and the host gets an updated headcount.`;
    if (!window.confirm(q)) return;
    setSeatBusy(guest_id);
    const r = await api<{ ok: boolean; run?: RunView; message?: string }>(`/api/live/runs/${encodeURIComponent(run.id)}/seat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guest_id, action }),
    });
    setSeatBusy(null);
    if (r.ok && r.run) onChange(r.run);
    else window.alert(r.message ?? "Could not change the seat.");
  };

  const feed = useMemo(() => {
    type Item = { at: string; kind: "mail" | "reply" | "info" | "error" | "ignored"; title: string; detail?: string; sub?: string; dry?: boolean; failed?: boolean };
    const items: Item[] = run.sent.map((s) => ({
      at: s.sent_at,
      kind: "mail",
      title: `${TYPE_NAME[s.type] ?? s.type} → ${s.to}`,
      detail: s.subject,
      sub: s.body,
      dry: s.dry_run,
      failed: !s.ok,
    }));
    for (const l of run.log) items.push({ at: l.at, kind: l.kind, title: l.text });
    return items.sort((a, b) => b.at.localeCompare(a.at));
  }, [run]);

  const sendReply = async () => {
    if (!guestId || !text.trim()) return;
    setBusy("reply");
    setMsg(null);
    const r = await api<{ ok: boolean; run?: RunView; message?: string }>(`/api/live/runs/${encodeURIComponent(run.id)}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guest_id: guestId, text }),
    });
    setBusy(null);
    if (r.ok && r.run) {
      onChange(r.run);
      setText("");
    } else setMsg(r.message ?? "Could not add the reply.");
  };

  const close = async () => {
    if (!window.confirm("Close RSVPs now? The escalations, waitlist notices and the Final headcount will be emailed straight away.")) return;
    setBusy("close");
    const r = await api<{ ok: boolean; run?: RunView }>(`/api/live/runs/${encodeURIComponent(run.id)}/close`, { method: "POST" });
    setBusy(null);
    if (r.ok && r.run) onChange(r.run);
  };

  return (
    <div className="run-panel">
      <section className={`card run-hero ${run.status === "open" ? "is-open" : "is-closed"}`}>
        <div className="run-hero-top">
          <div>
            <span className="eyebrow">{run.event_id}</span>
            <h2>{run.event_name}</h2>
            <div className="chips">
              <span className={`chip ${run.status === "open" ? "chip-live" : ""}`}>
                <span className={`dot ${run.status === "open" ? "dot-live" : "dot-done"}`} />
                {run.status === "open" ? "RSVPs open" : run.closed_early ? "Closed early by host" : "RSVPs closed"}
              </span>
              <span className="chip">
                <Icon.Mail size={14} /> {run.dry_run ? "Preview only (Gmail not connected)" : `From ${run.sender ?? "Gmail"}`}
              </span>
              <span className="chip">
                <Icon.Bell size={14} /> reminders every {run.event.reminder_gap_minutes} min · window {run.window_minutes.toFixed(run.closed_early ? 1 : 0)} min
              </span>
            </div>
          </div>
          {run.status === "open" && (
            <div className="countdown" aria-live="polite">
              <span className="muted small">Closes in</span>
              <b>{left > 0 ? mmss(left) : "closing…"}</b>
              <span className="muted small">at {clock(run.closes_at)}</span>
            </div>
          )}
        </div>
        <div className="progress" aria-hidden>
          <span style={{ width: `${run.status === "open" ? pct : 100}%` }} />
        </div>
        <div className="run-stats">
          <div>
            <b>
              {run.headcount}
              <small>/{run.capacity}</small>
            </b>
            <span>{run.status === "open" ? "seats if closed now" : "final headcount"}</span>
          </div>
          <div>
            <b>{run.reply_count}</b>
            <span>replies</span>
          </div>
          <div>
            <b>{run.emails_sent}</b>
            <span>emails sent</span>
          </div>
          <div>
            <b>{run.guests.filter((g) => g.replies.length === 0).length}</b>
            <span>not replied</span>
          </div>
        </div>
        {run.status === "open" && (
          <div className="run-actions">
            <button className="btn" onClick={onCheck} disabled={checking}>
              {checking ? <span className="spinner" /> : <Icon.Mail size={15} />} Check inbox now
            </button>
            <button className="btn" onClick={close} disabled={busy === "close"}>
              {busy === "close" ? <span className="spinner" /> : <Icon.X size={15} />} Close RSVPs now
            </button>
            <span className="muted small">This page checks automatically every 15 seconds while it is open.</span>
          </div>
        )}
        {run.warnings.length > 0 && (
          <details className="live-warn">
            <summary>
              <Icon.Alert size={14} /> {run.warnings.length} warning{run.warnings.length > 1 ? "s" : ""}
            </summary>
            <IssueList items={run.warnings} tone="warn" />
          </details>
        )}
      </section>

      {final && (
        <MailCard
          email={{ minute: final.minute, at: final.sent_at, to: final.to, subject: final.subject, body: final.body, type: final.type }}
          tone="primary"
          title={final.type === "headcount_update" ? "Updated headcount → host" : "Final headcount → host"}
        />
      )}

      <CateringPlanner
        eventId={run.event_id}
        guests={run.guests.map((g) => ({ ...g, replied: g.replies.length > 0 }))}
        capacity={run.capacity}
        total={run.headcount}
        dietary={run.preview_headcount.dietary}
        open={run.status === "open"}
      />

      <section className="card">
        <div className="card-title">
          <Icon.Chair size={18} /> Guests {run.status === "open" && <span className="muted small">(status if RSVPs closed now)</span>}
        </div>
        <div className="ltable-wrap">
          <table className="ltable">
            <thead>
              <tr>
                <th>Guest</th>
                <th>Status</th>
                <th>Seats</th>
                <th>Latest reply</th>
                <th>Follow-ups</th>
              </tr>
            </thead>
            <tbody>
              {run.guests.map((g) => {
                // Latest reply that counted; replies after RSVPs closed are listed in Activity, not here.
                const used = g.replies.filter((x) => x.minute <= run.window_minutes);
                const last = used[used.length - 1] ?? g.replies[g.replies.length - 1];
                return (
                  <tr key={g.guest_id}>
                    <td>
                      <b>{g.name || g.guest_id}</b>
                      {g.vip && <span className="pill pill-vip">VIP</span>}
                      <div className="muted small">
                        {g.guest_id} · {g.email}
                      </div>
                    </td>
                    <td>
                      {run.status === "open" && g.replies.length === 0 ? (
                        <span className="pill pill-wait">Waiting</span>
                      ) : run.status === "open" && g.clarification_sent && last?.interp.intent === "unclear" ? (
                        <span className="pill pill-clarify">Clarifying</span>
                      ) : (
                        <StatusPill status={g.status} />
                      )}
                      {g.do_not_contact && <div className="muted small">no more emails</div>}
                      {run.status === "closed" && g.status === "ATTENDING" && (
                        <button className="btn btn-sm host-btn" disabled={seatBusy === g.guest_id} onClick={() => seat(g.guest_id, "cancel")}>
                          Cancel seat
                        </button>
                      )}
                      {run.status === "closed" && g.status === "WAITLISTED" && (
                        <button
                          className="btn btn-sm btn-primary host-btn"
                          disabled={seatBusy === g.guest_id || 1 + g.plus_ones > run.capacity - run.headcount}
                          title={1 + g.plus_ones > run.capacity - run.headcount ? `Needs ${1 + g.plus_ones} seats` : undefined}
                          onClick={() => seat(g.guest_id, "promote")}
                        >
                          Promote
                        </button>
                      )}
                    </td>
                    <td className="num">{g.seats}</td>
                    <td className="reply-cell">
                      {last ? (
                        <>
                          <q>{last.text}</q>
                          <div className="small">
                            <span className={`intent intent-${last.interp.intent}`}>{last.interp.intent.replace("_", " ")}</span>
                            {last.interp.plus_ones > 0 && <span className="muted"> +{last.interp.plus_ones}</span>}
                            {last.interp.dietary.length > 0 && <span className="muted"> · {[...new Set(last.interp.dietary)].join(", ")}</span>}
                            <span className="muted">
                              {" "}
                              · {last.parser === "gemini" ? "Gemini" : "rules"} · {clock(last.at)}
                              {last.source === "manual" ? " · typed here" : ""}
                            </span>
                            {last.interp.reason && <span className="evidence">AI evidence: {last.interp.reason}</span>}
                          </div>
                        </>
                      ) : (
                        <span className="muted small">No reply yet</span>
                      )}
                    </td>
                    <td className="small">
                      {g.reminders_sent > 0 && <div>{g.reminders_sent} reminder{g.reminders_sent > 1 ? "s" : ""}</div>}
                      {g.clarification_sent && <div>clarification sent</div>}
                      {!g.reminders_sent && !g.clarification_sent && <span className="muted">none</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {run.status === "open" && (
        <section className="card">
          <div className="card-title">
            <Icon.Plus size={18} /> Type a reply for a guest
          </div>
          <p className="muted small">For testing without that guest&apos;s inbox. Real replies arrive by email and appear here automatically.</p>
          <div className="reply-form">
            <select value={guestId} onChange={(e) => setGuestId(e.target.value)} aria-label="Guest">
              {run.guests.map((g) => (
                <option key={g.guest_id} value={g.guest_id}>
                  {g.guest_id} · {g.name}
                </option>
              ))}
            </select>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendReply()}
              placeholder='e.g. "Yes, bringing my wife, she is vegetarian"'
              aria-label="Reply text"
            />
            <button className="btn btn-primary" onClick={sendReply} disabled={busy === "reply" || !text.trim()}>
              {busy === "reply" ? <span className="spinner" /> : null} Add reply
            </button>
          </div>
          {msg && <p className="small bad-text">{msg}</p>}
        </section>
      )}

      <section className="card">
        <div className="card-title">
          <Icon.Mail size={18} /> Activity
        </div>
        <ol className="feed">
          {feed.map((f, i) => (
            <li key={i} className={`feed-${f.kind} ${f.failed ? "feed-failed" : ""}`}>
              <span className="feed-time">{clock(f.at)}</span>
              <div className="feed-body">
                {f.kind === "mail" ? (
                  <details>
                    <summary>
                      <b>{f.title}</b>
                      {f.dry && <span className="tag-dry">dry run</span>}
                      {f.failed && <span className="tag-fail">failed</span>}
                      <div className="mono small">{f.detail}</div>
                    </summary>
                    <pre className="mail-body">{f.sub}</pre>
                  </details>
                ) : (
                  <span>{f.title}</span>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
