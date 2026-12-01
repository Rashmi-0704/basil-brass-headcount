"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import type { FailureResult, SimulationResult } from "@/lib/types.ts";
import { CopyButton, Icon, Logo, SectionTitle } from "./components/ui";
import { failsafe } from "./components/motion";
import { FailureView, SuccessView, type ApiError } from "./components/Results";

gsap.registerPlugin(useGSAP, ScrollTrigger);

type Result = SimulationResult | FailureResult | ApiError;

interface ReplyRow {
  guest_id: string;
  minute: string;
  text: string;
}

const REPO = "https://github.com/Rashmi-0704/basil-brass-headcount";

const SAMPLES = [
  { file: "01_official_template_example.xlsx", short: "Template", label: "Official template example", desc: "One VIP, no replies: shows the escalation and the Final headcount email.", tone: "ok" },
  { file: "02_full_scenario_with_replies.xlsx", short: "Full scenario", label: "Full scenario: 10 guests, 8 seats", desc: "Plus-ones, a maybe that gets a clarification, an opt-out, VIP priority and a waitlist.", tone: "ok", featured: true },
  { file: "03_invalid_missing_event_sheet.xlsx", short: "Missing sheet", label: "Invalid: missing Event sheet", desc: "Nothing is sent. With no host email, the error shows on screen only.", tone: "bad" },
  { file: "04_invalid_empty_guest_list.xlsx", short: "Empty list", label: "Invalid: empty guest list", desc: "The host is told what's wrong. Guests get nothing.", tone: "bad" },
  { file: "05_invalid_guest_without_email.xlsx", short: "No email", label: "Invalid: guest without email", desc: "The error names the guest and the row.", tone: "bad" },
  { file: "06_invalid_no_host_email.xlsx", short: "No host", label: "Invalid: no host email", desc: "Nobody can be notified, so the error stays on screen.", tone: "bad" },
];

const STEPS = [
  { icon: Icon.Upload, title: "Upload the guest list", text: "One .xlsx per event: a Guests sheet and an Event sheet. The file is checked first, and if anything's wrong, nothing goes to guests." },
  { icon: Icon.Mail, title: "Guests are emailed", text: "Everyone is invited once. Non-repliers get up to 2 reminders. Unclear replies get exactly one clarifying question." },
  { icon: Icon.Sparkle, title: "Replies are read", text: "Who's coming, how many they're bringing, and each person's dietary needs, from replies like “will bring my wife, both veg”. Read by Gemini when an API key is configured, with a keyword-rules fallback. Results show which one was used." },
  { icon: Icon.Chair, title: "Seats, then one email", text: "VIPs are seated first, then everyone else by reply order, never above capacity. The host gets one Final headcount email." },
];

const LOADING = ["Checking the guest list…", "Emailing guests…", "Reading guest replies…", "Running the RSVP clock…", "Seating guests…"];

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [rows, setRows] = useState<ReplyRow[]>([]);
  const [useEditor, setUseEditor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [origin, setOrigin] = useState("https://basil-brass-rsvp-headcount.vercel.app");
  const [apiTab, setApiTab] = useState<"multipart" | "raw" | "json">("multipart");
  const page = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    if (!busy) return;
    setLoadingStep(0);
    const id = setInterval(() => setLoadingStep((s) => Math.min(s + 1, LOADING.length - 1)), 650);
    return () => clearInterval(id);
  }, [busy]);

  // ---- page-level animation ----
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", (ctx) => {
        const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
        tl.from(".nav", { y: -20, opacity: 0, duration: 0.5 })
          .from(".hero-word", { yPercent: 110, opacity: 0, duration: 0.8, stagger: 0.06 }, "-=0.35")
          .from(".uploader", { y: 30, opacity: 0, scale: 0.98, duration: 0.8 }, "<0.1")
          .from(".hero-sub, .hero-points li", { y: 14, opacity: 0, duration: 0.5, stagger: 0.06 }, "-=0.6")
          .from(".hero-stat", { y: 12, opacity: 0, duration: 0.45, stagger: 0.06 }, "-=0.4");
        gsap.to(".blob-1", { x: 60, y: 40, duration: 9, repeat: -1, yoyo: true, ease: "sine.inOut" });
        gsap.to(".blob-2", { x: -50, y: 30, duration: 11, repeat: -1, yoyo: true, ease: "sine.inOut" });
        gsap.to(".blob-3", { x: 30, y: -40, duration: 13, repeat: -1, yoyo: true, ease: "sine.inOut" });

        gsap.utils.toArray<HTMLElement>(".sr").forEach((el) => {
          gsap.from(el.querySelectorAll(".sr-item"), {
            y: 36,
            opacity: 0,
            duration: 0.7,
            ease: "power3.out",
            stagger: 0.1,
            scrollTrigger: { trigger: el, start: "top 82%", once: true },
          });
        });
        return failsafe(ctx, 2200);
      });
      return () => mm.revert();
    },
    { scope: page },
  );

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    setFile(f);
    setResult(null);
    gsap.fromTo(".file-chip", { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: "back.out(2)" });
  };

  const loadSample = useCallback(async (name: string, scroll = false) => {
    try {
      const res = await fetch(`/samples/${name}`);
      const blob = await res.blob();
      pick(new File([blob], name, { type: blob.type }));
      if (scroll) document.getElementById("top")?.scrollIntoView({ behavior: "smooth" });
    } catch {
      /* ignore */
    }
  }, []);

  const run = async () => {
    if (!file || busy) return;
    setBusy(true);
    setResult(null);
    const started = Date.now();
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
      // keep the loading story on screen briefly so it reads as a process, not a flash
      const wait = Math.max(0, 1200 - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
      setResult(data);
    } catch (e) {
      setResult({ ok: false, error: "NETWORK_ERROR", message: `Could not reach the server: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    }
  };

  const updateRow = (i: number, patch: Partial<ReplyRow>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const curl = {
    multipart: `curl -F file=@event.xlsx ${origin}/api/process`,
    raw: `curl --data-binary @event.xlsx \\\n  -H "Content-Type: application/octet-stream" \\\n  ${origin}/api/process`,
    json: `curl -H "Content-Type: application/json" -d '{\n  "guests": [{"guest_id":"G001","name":"Neha Joshi",\n              "email":"neha.joshi@example.com","vip":"Yes"}],\n  "event": {"event_id":"EV-01","event_name":"Annual Client Dinner",\n            "venue_capacity":60,"host_email":"host@example.com",\n            "reminder_gap_minutes":15,"rsvp_window_minutes":45},\n  "replies": [{"guest_id":"G001","minutes_after_start":5,\n               "reply":"Yes, coming with my wife. Both vegetarian."}]\n}' ${origin}/api/process`,
  };

  const ok = result && result.ok ? (result as SimulationResult) : null;
  const bad = result && !result.ok ? (result as FailureResult | ApiError) : null;

  return (
    <div ref={page} className="page" id="top">
      <div className="bg" aria-hidden>
        <div className="blob blob-1" />
        <div className="blob blob-2" />
        <div className="blob blob-3" />
        <div className="grain" />
      </div>

      <nav className="nav">
        <a className="brand" href="#top">
          <Logo size={34} />
          <span>
            <b>Basil &amp; Brass</b>
            <small>Headcount</small>
          </span>
        </a>
        <div className="nav-links">
          <a href="#how">How it works</a>
          <a href="#samples">Samples</a>
          <a href="/live">Live email mode</a>
          <a className="btn btn-sm btn-primary" href="#top">
            <Icon.Upload size={15} /> Upload a list
          </a>
        </div>
      </nav>

      <header className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Events agency · Pune</span>
          <h1>
            {["Get", "the", "headcount"].map((w) => (
              <span className="hero-mask" key={w}>
                <span className="hero-word">{w}</span>
              </span>
            ))}
            <span className="hero-mask">
              <span className="hero-word accent">right.</span>
            </span>
          </h1>
          <p className="hero-sub">
            Upload the guest list and the agent runs the whole RSVP window: invites, reminders, one clarifying question, reading every reply, then
            seating by the rules. The host gets one reliable headcount with a dietary summary, and nobody on the team chases anyone.
          </p>
        </div>
        <div className="hero-extra">
          <ul className="hero-points">
            <li><Icon.Check size={16} /> VIPs seated first, never over capacity</li>
            <li><Icon.Check size={16} /> At most 2 reminders, 1 clarifying question</li>
            <li><Icon.Check size={16} /> Talks to guests and the host only, never the caterer</li>
          </ul>
          <div className="hero-stats">
            <div className="hero-stat"><b>1 in 3</b><span>events had the wrong count</span></div>
            <div className="hero-stat"><b>₹40–60k</b><span>lost per over-order</span></div>
            <div className="hero-stat"><b>0</b><span>guests to chase by hand</span></div>
          </div>
        </div>

        {/* ---------------- Uploader ---------------- */}
        <section className="uploader" aria-label="Run an event">
          <div className="up-step">
            <span className="up-num">1</span>
            <div className="up-body">
              <h3>Upload the event workbook</h3>
              <div
                className={`drop ${over ? "is-over" : ""} ${file ? "has-file" : ""}`}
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
                {file ? (
                  <div className="file-chip" onClick={(e) => e.stopPropagation()}>
                    <Icon.File size={20} />
                    <span className="file-name">{file.name}</span>
                    <span className="muted small">{(file.size / 1024).toFixed(1)} KB</span>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Remove file"
                      onClick={() => {
                        setFile(null);
                        setResult(null);
                        if (inputRef.current) inputRef.current.value = "";
                      }}
                    >
                      <Icon.X size={16} />
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="drop-icon">
                      <Icon.Upload size={22} />
                    </span>
                    <strong>Drop your .xlsx here</strong>
                    <span className="muted small">or click to browse</span>
                  </>
                )}
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  hidden
                  onChange={(e) => pick(e.target.files?.[0])}
                />
              </div>
              <div className="quick">
                <span className="muted small">No file handy? Try one:</span>
                {SAMPLES.filter((s) => ["Template", "Full scenario", "No email"].includes(s.short)).map((s) => (
                  <button type="button" key={s.file} className={`qchip qchip-${s.tone}`} onClick={() => loadSample(s.file)}>
                    {s.short}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="up-step">
            <span className="up-num">2</span>
            <div className="up-body">
              <div className="up-row">
                <h3>
                  Guest replies <span className="muted small">(optional)</span>
                </h3>
                <label className="switch">
                  <input type="checkbox" checked={useEditor} onChange={(e) => {
                    setUseEditor(e.target.checked);
                    if (e.target.checked && rows.length === 0) setRows([{ guest_id: "", minute: "", text: "" }]);
                  }} />
                  <span className="switch-track"><span className="switch-thumb" /></span>
                  <span className="small">Type them here</span>
                </label>
              </div>
              {!useEditor ? (
                <p className="muted small">
                  Replies come from the workbook's <code>Replies</code> sheet. With no replies, everyone ends as NO_REPLY and silent VIPs are
                  escalated.
                </p>
              ) : (
                <div className="editor">
                  <div className="ed-head muted small">
                    <span>Guest ID</span>
                    <span>Minute</span>
                    <span>What they wrote</span>
                    <span />
                  </div>
                  {rows.map((r, i) => (
                    <div className="ed-row" key={i}>
                      <input placeholder="G001" value={r.guest_id} onChange={(e) => updateRow(i, { guest_id: e.target.value })} aria-label="Guest ID" />
                      <input placeholder="5" inputMode="numeric" value={r.minute} onChange={(e) => updateRow(i, { minute: e.target.value })} aria-label="Minute" />
                      <input placeholder="Yes! Bringing my wife, we're both vegetarian." value={r.text} onChange={(e) => updateRow(i, { text: e.target.value })} aria-label="Reply text" />
                      <button type="button" className="icon-btn" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove reply">
                        <Icon.X size={15} />
                      </button>
                    </div>
                  ))}
                  <div className="ed-actions">
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRows([...rows, { guest_id: "", minute: "", text: "" }])}>
                      <Icon.Plus size={15} /> Add reply
                    </button>
                    <span className="muted small">These replace the workbook's Replies sheet. Minute = minutes after the first email.</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="up-step up-step-last">
            <span className="up-num">3</span>
            <div className="up-body">
              <button type="button" className="btn btn-primary btn-lg btn-block" disabled={!file || busy} onClick={run}>
                {busy ? (
                  <>
                    <span className="spinner" /> {LOADING[loadingStep]}
                  </>
                ) : (
                  <>
                    <Icon.Play size={16} /> Run the RSVP window
                  </>
                )}
              </button>
              <p className="muted small center">
                {file ? "The whole RSVP window runs instantly on a simulated clock, and you'll see every email." : "Upload a file or pick a sample to start."}
              </p>
            </div>
          </div>
        </section>
      </header>

      <main className="wrap" ref={resultRef}>
        {busy && (
          <div className="loading card" aria-live="polite">
            {LOADING.map((l, i) => (
              <div key={l} className={`ld ${i < loadingStep ? "is-done" : i === loadingStep ? "is-now" : ""}`}>
                <span className="ld-dot">{i < loadingStep ? <Icon.Check size={12} /> : null}</span>
                {l.replace("…", "")}
              </div>
            ))}
          </div>
        )}
        {bad && <FailureView result={bad} />}
        {ok && <SuccessView result={ok} />}

        <section id="how" className="section sr">
          <SectionTitle eyebrow="How it works" title="From spreadsheet to a headcount you can trust" sub="Every rule in the brief is enforced by code. Only reading what guests write uses AI (Gemini, when configured), with keyword rules as the fallback." />
          <div className="steps">
            {STEPS.map((s, i) => (
              <div className="step sr-item" key={s.title}>
                <span className="step-n">0{i + 1}</span>
                <span className="step-icon">
                  <s.icon size={22} />
                </span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
          <div className="rules sr-item">
            <div><Icon.Shield size={18} /> Declined or “leave me alone”? Never emailed again.</div>
            <div><Icon.Crown size={18} /> Silent VIP at close? Not counted, and the host is told straight away.</div>
            <div><Icon.Alert size={18} /> Broken file? The host is told exactly what's wrong, and nothing goes to guests.</div>
          </div>
        </section>

        <section id="samples" className="section sr">
          <SectionTitle eyebrow="Try it" title="Sample files" sub="Load one into the uploader with one click, or download it to look at in Excel." />
          <div className="samples">
            {SAMPLES.map((s) => (
              <div className={`sample sr-item ${s.featured ? "is-featured" : ""}`} key={s.file}>
                <div className="sample-top">
                  <span className={`sample-badge sb-${s.tone}`}>{s.tone === "ok" ? "Valid" : "Invalid"}</span>
                  {s.featured && <span className="sample-badge sb-feat">Best demo</span>}
                </div>
                <h3>{s.label}</h3>
                <p>{s.desc}</p>
                <div className="sample-actions">
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => loadSample(s.file, true)}>
                    <Icon.Play size={14} /> Load
                  </button>
                  <a className="btn btn-sm btn-ghost" href={`/samples/${s.file}`} download>
                    <Icon.Download size={14} /> Download
                  </a>
                </div>
              </div>
            ))}
          </div>
          <div className="format sr-item">
            <div>
              <h4>Guests sheet</h4>
              <code>guest_id | name | email | vip</code>
            </div>
            <div>
              <h4>Event sheet (one row)</h4>
              <code>event_id | event_name | venue_capacity | host_email | reminder_gap_minutes | rsvp_window_minutes</code>
            </div>
            <div>
              <h4>Replies sheet (optional)</h4>
              <code>guest_id | minutes_after_start | reply</code>
            </div>
          </div>
        </section>

        <details id="api" className="devbox">
          <summary>
            <Icon.Code size={16} /> For developers: use the same engine over an API
          </summary>
          <p className="muted small">
            POST the workbook and get JSON back. A valid file returns 200 with <code>ok: true</code>; an invalid one returns 400 with{" "}
            <code>ok: false</code> and the list of errors.
          </p>
          <div className="api">
            <div className="api-tabs">
              {(["multipart", "raw", "json"] as const).map((t) => (
                <button type="button" key={t} className={`tab ${apiTab === t ? "is-active" : ""}`} onClick={() => setApiTab(t)}>
                  {t === "multipart" ? "Multipart upload" : t === "raw" ? "Raw .xlsx body" : "JSON"}
                </button>
              ))}
              <span className="api-copy">
                <CopyButton text={curl[apiTab]} />
              </span>
            </div>
            <pre className="code">{curl[apiTab]}</pre>
            <p className="muted small">
              Any file field name works. Add a <code>replies</code> field (a JSON array) to replace the Replies sheet.{" "}
              <a href="/api/process" target="_blank" rel="noreferrer">GET /api/process</a> shows full usage.
            </p>
          </div>
        </details>
      </main>

      <footer className="footer">
        <div className="brand">
          <Logo size={26} />
          <span>Basil &amp; Brass Events · Pune</span>
        </div>
        <span className="muted small">Talks to guests and the host only. Never the caterer.</span>
        <a href={REPO} target="_blank" rel="noreferrer" className="muted small">
          Source code
        </a>
      </footer>
    </div>
  );
}
