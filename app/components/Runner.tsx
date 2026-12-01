"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import type { FailureResult, SimulationResult } from "@/lib/types.ts";
import { Icon } from "./ui";
import { FailureView, SuccessView, type ApiError } from "./Results";

type Result = SimulationResult | FailureResult | ApiError;

interface ReplyRow {
  guest_id: string;
  minute: string;
  text: string;
}

const LOADING = ["Checking the guest list…", "Emailing guests…", "Reading guest replies…", "Running the RSVP clock…", "Seating guests…"];

export interface SampleRequest {
  file: string;
  nonce: number;
}

/**
 * Upload card + results. `simple` (front page): file and Run only.
 * `full` (Demo tab): adds the reply editor and can be driven by a sample request.
 */
export function Runner({ mode = "simple", sample }: { mode?: "simple" | "full"; sample?: SampleRequest | null }) {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [rows, setRows] = useState<ReplyRow[]>([]);
  const [useEditor, setUseEditor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!busy) return;
    setLoadingStep(0);
    const id = setInterval(() => setLoadingStep((s) => Math.min(s + 1, LOADING.length - 1)), 650);
    return () => clearInterval(id);
  }, [busy]);

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    setFile(f);
    setResult(null);
    requestAnimationFrame(() => gsap.fromTo(".file-chip", { scale: 0.92, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: "back.out(2)" }));
  };

  const run = async (f: File | null = file, withEditor = mode === "full" && useEditor) => {
    if (!f || busy) return;
    setBusy(true);
    setResult(null);
    const started = Date.now();
    try {
      const fd = new FormData();
      fd.append("file", f);
      if (withEditor) {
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
      await new Promise((r) => setTimeout(r, Math.max(0, 1100 - (Date.now() - started))));
      setResult(data);
    } catch (e) {
      setResult({ ok: false, error: "NETWORK_ERROR", message: `Could not reach the server: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    }
  };

  // Demo tab: "Run this sample" loads the file and runs it in one click.
  useEffect(() => {
    if (!sample) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/samples/${sample.file}`);
        const blob = await res.blob();
        if (cancelled) return;
        const f = new File([blob], sample.file, { type: blob.type });
        setFile(f);
        setUseEditor(false);
        cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        await run(f, false);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sample?.nonce]);

  const updateRow = (i: number, patch: Partial<ReplyRow>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const ok = result && result.ok ? (result as SimulationResult) : null;
  const bad = result && !result.ok ? (result as FailureResult | ApiError) : null;

  return (
    <>
      <section className={`uploader runner runner-${mode}`} aria-label="Run an event" ref={cardRef}>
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
                  <span className="muted small">or click to browse · Guests and Event sheets</span>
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
          </div>
        </div>

        {mode === "full" && (
          <div className="up-step">
            <span className="up-num">2</span>
            <div className="up-body">
              <div className="up-row">
                <h3>
                  Guest replies <span className="muted small">(optional)</span>
                </h3>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={useEditor}
                    onChange={(e) => {
                      setUseEditor(e.target.checked);
                      if (e.target.checked && rows.length === 0) setRows([{ guest_id: "", minute: "", text: "" }]);
                    }}
                  />
                  <span className="switch-track">
                    <span className="switch-thumb" />
                  </span>
                  <span className="small">Type them here</span>
                </label>
              </div>
              {!useEditor ? (
                <p className="muted small">
                  Replies come from the workbook&apos;s <code>Replies</code> sheet. With no replies, everyone ends as NO_REPLY and silent VIPs are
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
                    <span className="muted small">These replace the workbook&apos;s Replies sheet. Minute = minutes after the first email.</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="up-step up-step-last">
          <span className="up-num">{mode === "full" ? 3 : 2}</span>
          <div className="up-body">
            <button type="button" className="btn btn-primary btn-lg btn-block" disabled={!file || busy} onClick={() => run()}>
              {busy ? (
                <>
                  <span className="spinner" /> {LOADING[loadingStep]}
                </>
              ) : (
                <>
                  <Icon.Play size={16} /> Get the headcount
                </>
              )}
            </button>
            <p className="muted small center">
              {file ? "The RSVP window runs on a simulated clock, and you'll see every email." : "Choose your guest list to start."}
            </p>
          </div>
        </div>
      </section>

      <div className="runner-results" ref={resultRef}>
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
      </div>
    </>
  );
}
