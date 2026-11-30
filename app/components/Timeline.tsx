"use client";

import { useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { Email, GuestResult, ReplyRecord } from "@/lib/types.ts";
import { Icon, typeLabel } from "./ui";
import { failsafe } from "./motion";

interface Moment {
  minute: number;
  emails: Email[];
  replies: { guest: GuestResult; rec: ReplyRecord }[];
}

const DURATION = 3.2;

const INTENT_LABEL: Record<string, string> = {
  attending: "attending",
  declined: "declined",
  unclear: "unclear",
  opt_out: "opted out",
  ignored: "ignored (late)",
};

/** The RSVP window on the simulated clock, with a GSAP playhead that replays it. */
export function Timeline({ emails, guests, window }: { emails: Email[]; guests: GuestResult[]; window: number }) {
  const root = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const [selected, setSelected] = useState<number>(window);

  const { moments, end } = useMemo(() => {
    const map = new Map<number, Moment>();
    const get = (m: number) => {
      if (!map.has(m)) map.set(m, { minute: m, emails: [], replies: [] });
      return map.get(m)!;
    };
    for (const e of emails) get(e.minute).emails.push(e);
    for (const g of guests) for (const r of g.replies) get(r.minute).replies.push({ guest: g, rec: r });
    const list = [...map.values()].sort((a, b) => a.minute - b.minute);
    const maxMinute = Math.max(window, ...list.map((m) => m.minute));
    return { moments: list, end: maxMinute > window ? maxMinute * 1.04 : window };
  }, [emails, guests, window]);

  const pos = (m: number) => `${(m / (end || 1)) * 100}%`;

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        { motion: "(prefers-reduced-motion: no-preference)", reduce: "(prefers-reduced-motion: reduce)" },
        (ctx) => {
          const reduce = ctx.conditions?.reduce;
          const counter = { v: 0 };
          const clock = root.current?.querySelector(".tl-clock-n");
          const tl = gsap.timeline({ paused: true, defaults: { ease: "none" } });
          tl.fromTo(".tl-playhead", { left: "0%" }, { left: pos(window), duration: DURATION }, 0);
          tl.fromTo(".tl-progress", { width: "0%" }, { width: pos(window), duration: DURATION }, 0);
          tl.fromTo(
            counter,
            { v: 0 },
            {
              v: window,
              duration: DURATION,
              onUpdate: () => {
                if (clock) clock.textContent = String(Math.round(counter.v));
              },
            },
            0,
          );
          root.current?.querySelectorAll<HTMLElement>(".tl-marker").forEach((el) => {
            const m = Number(el.dataset.minute);
            const at = Math.min(DURATION, (m / (window || 1)) * DURATION);
            tl.fromTo(el, { scale: 0.2, opacity: 0.25 }, { scale: 1, opacity: 1, duration: 0.35, ease: "back.out(3)" }, at);
          });
          tlRef.current = tl;
          if (reduce) tl.progress(1);
          else tl.play(0);
          return failsafe(ctx, 4500);
        },
      );
      return () => mm.revert();
    },
    { scope: root, dependencies: [moments, end, window] },
  );

  const current = moments.find((m) => m.minute === selected);
  const reminderMinutes = moments.filter((m) => m.emails.some((e) => e.type === "reminder")).map((m) => m.minute);

  return (
    <div className="timeline" ref={root}>
      <div className="tl-top">
        <div className="tl-clock" aria-live="off">
          <span className="muted">Simulated clock</span>
          <strong>
            minute <span className="tl-clock-n">{window}</span>
            <span className="muted"> / {window}</span>
          </strong>
        </div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => tlRef.current?.play(0)}>
          <Icon.Play size={14} /> Replay
        </button>
      </div>

      <div className="tl-track-wrap">
        <div className="tl-lane-label">Emails</div>
        <div className="tl-lane-label tl-lane-label-2">Replies</div>
        <div className="tl-track">
          <div className="tl-rail" />
          <div className="tl-progress" />
          {end > window && <div className="tl-after" style={{ left: pos(window) }} title="After the RSVP window - replies ignored" />}
          <div className="tl-close" style={{ left: pos(window) }}>
            <span>close</span>
          </div>
          <div className="tl-playhead" />
          {moments.map((m) => {
            const isClose = m.minute === window;
            const hasMail = m.emails.length > 0;
            const hasReply = m.replies.length > 0;
            const kinds = new Set(m.emails.map((e) => e.type));
            const mailKind = isClose
              ? "close"
              : kinds.has("clarification")
                ? "clarification"
                : kinds.has("reminder")
                  ? "reminder"
                  : kinds.has("invite")
                    ? "invite"
                    : "other";
            const replyKind = m.replies.some((r) => r.rec.intent === "ignored")
              ? "ignored"
              : m.replies.length === 1
                ? m.replies[0].rec.intent
                : "multi";
            return (
              <div key={m.minute}>
                {hasMail && (
                  <button
                    type="button"
                    className={`tl-marker tl-mail k-${mailKind} ${selected === m.minute ? "is-sel" : ""}`}
                    style={{ left: pos(m.minute) }}
                    data-minute={m.minute}
                    onClick={() => setSelected(m.minute)}
                    aria-label={`Minute ${m.minute}: ${m.emails.length} email(s)`}
                  >
                    {m.emails.length > 1 ? m.emails.length : ""}
                  </button>
                )}
                {hasReply && (
                  <button
                    type="button"
                    className={`tl-marker tl-reply k-${replyKind} ${selected === m.minute ? "is-sel" : ""}`}
                    style={{ left: pos(m.minute) }}
                    data-minute={m.minute}
                    onClick={() => setSelected(m.minute)}
                    aria-label={`Minute ${m.minute}: ${m.replies.length} reply(ies)`}
                  />
                )}
              </div>
            );
          })}
        </div>
        <div className="tl-axis">
          <span style={{ left: "0%" }}>0</span>
          {reminderMinutes.map((m) => (
            <span key={m} style={{ left: pos(m) }}>
              {m}
            </span>
          ))}
          <span style={{ left: pos(window) }}>{window}</span>
        </div>
      </div>

      <div className="tl-detail" key={selected}>
        <div className="tl-detail-head">
          <span className="chip">minute {selected}</span>
          <span className="muted small">{selected === window ? "Window closes: seats allocated, outcomes sent" : selected > window ? "After the window" : "During the window"}</span>
        </div>
        {!current && <p className="muted small">Pick a marker on the timeline to see what happened.</p>}
        {current?.replies.map(({ guest, rec }, i) => (
          <div className="tl-item" key={`r${i}`}>
            <span className={`dot k-${rec.intent}`} />
            <div>
              <div>
                <span className="mono strong">{guest.guest_id}</span> replied <q>{rec.text}</q>
              </div>
              <div className="muted small">
                Read as <b>{INTENT_LABEL[rec.intent] ?? rec.intent}</b>
                {rec.plus_ones ? ` · +${rec.plus_ones}` : ""}
                {rec.dietary.length ? ` · ${rec.dietary.join(", ")}` : ""}
                {rec.handling ? ` — ${rec.handling}` : ""}
              </div>
            </div>
          </div>
        ))}
        {current &&
          groupEmails(current.emails).map((g, i) => (
            <div className="tl-item" key={`e${i}`}>
              <span className={`dot k-mail-${g.type}`} />
              <div>
                <div>
                  <b>{typeLabel(g.type)}</b>
                  {g.count > 1 ? ` ×${g.count}` : ""} <span className="muted">→ {g.to}</span>
                </div>
                <div className="muted small mono">{g.subject}</div>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}

function groupEmails(emails: Email[]) {
  const out: { type: string; count: number; to: string; subject: string }[] = [];
  for (const e of emails) {
    const last = out.find((o) => o.type === e.type && (e.type === "invite" || e.type === "reminder" || e.type === "confirmation"));
    if (last) {
      last.count++;
      last.to = `${last.count} guests`;
    } else {
      out.push({ type: e.type, count: 1, to: e.to, subject: e.subject });
    }
  }
  return out;
}
