"use client";

import { useEffect, useState } from "react";
import { CopyButton, Icon, SectionTitle } from "../components/ui";
import { Runner, type SampleRequest } from "../components/Runner";
import { Backdrop, SiteFooter, SiteNav } from "../components/SiteNav";

const SAMPLES = [
  { file: "02_full_scenario_with_replies.xlsx", label: "Full scenario: 10 guests, 8 seats", desc: "Plus-ones, a maybe that gets a clarification, an opt-out, VIP priority and a waitlist.", tone: "ok", featured: true },
  { file: "01_official_template_example.xlsx", label: "Official template example", desc: "One VIP who never replies: escalation to the host and the Final headcount.", tone: "ok" },
  { file: "03_invalid_missing_event_sheet.xlsx", label: "Missing Event sheet", desc: "Nothing is sent. With no host email, the error shows on screen only.", tone: "bad" },
  { file: "04_invalid_empty_guest_list.xlsx", label: "Empty guest list", desc: "The host is told what's wrong. Guests get nothing.", tone: "bad" },
  { file: "05_invalid_guest_without_email.xlsx", label: "Guest without email", desc: "The error names the guest and the row.", tone: "bad" },
  { file: "06_invalid_no_host_email.xlsx", label: "No host email", desc: "Nobody can be notified, so the error stays on screen.", tone: "bad" },
];

const STEPS = [
  { icon: Icon.Upload, title: "Upload the guest list", text: "One .xlsx per event: a Guests sheet and an Event sheet. The file is checked first; if anything is wrong, nothing goes to guests." },
  { icon: Icon.Mail, title: "Guests are emailed", text: "Everyone is invited once. Non-repliers get up to 2 reminders. An unclear reply gets exactly one clarifying question." },
  { icon: Icon.Sparkle, title: "Replies are read", text: "Who is coming, how many they bring and each person's dietary needs, read by Gemini, with keyword rules as the fallback." },
  { icon: Icon.Chair, title: "Seats, then one email", text: "VIPs are seated first, then everyone else by reply order, never above capacity. The host gets one Final headcount email." },
];

export default function DemoPage() {
  const [sample, setSample] = useState<SampleRequest | null>(null);
  const [origin, setOrigin] = useState("https://basil-brass-rsvp-headcount.vercel.app");
  const [apiTab, setApiTab] = useState<"multipart" | "raw" | "json">("multipart");
  useEffect(() => setOrigin(window.location.origin), []);

  const curl = {
    multipart: `curl -F file=@event.xlsx ${origin}/api/process`,
    raw: `curl --data-binary @event.xlsx \\\n  -H "Content-Type: application/octet-stream" \\\n  ${origin}/api/process`,
    json: `curl -H "Content-Type: application/json" -d '{\n  "guests": [{"guest_id":"G001","name":"Neha Joshi",\n              "email":"neha.joshi@example.com","vip":"Yes"}],\n  "event": {"event_id":"EV-01","event_name":"Annual Client Dinner",\n            "venue_capacity":60,"host_email":"host@example.com",\n            "reminder_gap_minutes":15,"rsvp_window_minutes":45},\n  "replies": [{"guest_id":"G001","minutes_after_start":5,\n               "reply":"Yes, coming with my wife. Both vegetarian."}]\n}' ${origin}/api/process`,
  };

  return (
    <div className="page">
      <Backdrop />
      <SiteNav />

      <main className="wrap demo">
        <header className="page-head">
          <span className="eyebrow">Demo &amp; testing</span>
          <h1>Try it with sample guest lists</h1>
          <p className="home-sub">Run a ready-made scenario in one click, type your own guest replies, and see how the rules work.</p>
          <nav className="jump" aria-label="On this page">
            <a href="#samples">Samples</a>
            <a href="#custom">Custom run</a>
            <a href="#how">How it works</a>
            <a href="#format">File format</a>
            <a href="#api">API</a>
          </nav>
        </header>

        <section id="samples" className="section demo-section">
          <SectionTitle eyebrow="One click" title="Sample guest lists" sub="Run one to see the full result below, or download it to open in Excel." />
          <div className="samples">
            {SAMPLES.map((s) => (
              <div className={`sample ${s.featured ? "is-featured" : ""}`} key={s.file}>
                <div className="sample-top">
                  <span className={`sample-badge sb-${s.tone}`}>{s.tone === "ok" ? "Valid" : "Invalid"}</span>
                  {s.featured && <span className="sample-badge sb-feat">Best demo</span>}
                </div>
                <h3>{s.label}</h3>
                <p>{s.desc}</p>
                <div className="sample-actions">
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => setSample({ file: s.file, nonce: Date.now() })}>
                    <Icon.Play size={14} /> Run
                  </button>
                  <a className="btn btn-sm btn-ghost" href={`/samples/${s.file}`} download>
                    <Icon.Download size={14} /> Download
                  </a>
                </div>
              </div>
            ))}
            <div className="sample sample-live">
              <div className="sample-top">
                <span className="sample-badge sb-feat">Live email</span>
              </div>
              <h3>Live email demo template</h3>
              <p>5 guests, 4 seats, reminders every 2 min, closes after 6 min. Replace YOURNAME with your Gmail name, then upload it in the Live email tab.</p>
              <div className="sample-actions">
                <a className="btn btn-sm btn-ghost" href="/samples/07_live_demo_template.xlsx" download>
                  <Icon.Download size={14} /> Download
                </a>
                <a className="btn btn-sm btn-ghost" href="/live">
                  <Icon.Mail size={14} /> Open Live email
                </a>
              </div>
            </div>
          </div>
        </section>

        <section id="custom" className="section demo-section">
          <SectionTitle eyebrow="Your file, your replies" title="Custom run" sub="Upload any workbook and, if you like, type the guest replies yourself instead of using a Replies sheet." />
          <div className="demo-runner">
            <Runner mode="full" sample={sample} />
          </div>
        </section>

        <section id="how" className="section demo-section">
          <SectionTitle eyebrow="How it works" title="From spreadsheet to a headcount you can trust" sub="Every rule is enforced by code. Only reading what guests write uses AI." />
          <div className="steps">
            {STEPS.map((s, i) => (
              <div className="step" key={s.title}>
                <span className="step-n">0{i + 1}</span>
                <span className="step-icon">
                  <s.icon size={22} />
                </span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
          <div className="rules">
            <div>
              <Icon.Shield size={18} /> Declined or &ldquo;leave me alone&rdquo;? Never emailed again.
            </div>
            <div>
              <Icon.Crown size={18} /> Silent VIP at close? Not counted, and the host is told straight away.
            </div>
            <div>
              <Icon.Alert size={18} /> Broken file? The host is told exactly what&apos;s wrong, and nothing goes to guests.
            </div>
          </div>
        </section>

        <section id="format" className="section demo-section">
          <SectionTitle eyebrow="Input" title="File format" sub="One .xlsx per event. Sheet and column names are matched case-insensitively." />
          <div className="format">
            <div>
              <h4>Guests sheet</h4>
              <code>guest_id | name | email | vip</code>
            </div>
            <div>
              <h4>Event sheet (one row)</h4>
              <code>event_id | event_name | venue_capacity | host_email | reminder_gap_minutes | rsvp_window_minutes</code>
            </div>
            <div>
              <h4>Replies sheet (optional, instant mode)</h4>
              <code>guest_id | minutes_after_start | reply</code>
            </div>
          </div>
        </section>

        <section id="api" className="section demo-section">
          <SectionTitle eyebrow="For developers" title="Same engine over an API" sub="POST the workbook and get JSON back: 200 with ok: true for a valid file, 400 with ok: false and every error for an invalid one." />
          <div className="api devbox-open">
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
              <a href="/api/process" target="_blank" rel="noreferrer">
                GET /api/process
              </a>{" "}
              shows full usage.
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
