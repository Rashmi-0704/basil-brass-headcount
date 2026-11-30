"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { GuestResult } from "@/lib/types.ts";
import { failsafe } from "./motion";

const MAX_DRAWN = 240;

interface Seat {
  guest?: GuestResult;
  lead?: boolean;
}

/** Visual of the venue: one dot per seat, coloured by party. Waitlisted parties sit outside the room. */
export function SeatMap({ guests, capacity }: { guests: GuestResult[]; capacity: number }) {
  const root = useRef<HTMLDivElement>(null);

  // seated order = VIPs first, then the order they were seated (roster order is fine for display)
  const seated = guests.filter((g) => g.status === "ATTENDING").sort((a, b) => Number(b.vip) - Number(a.vip));
  const waitlisted = guests.filter((g) => g.status === "WAITLISTED");
  const seats: Seat[] = [];
  for (const g of seated) for (let i = 0; i < g.seats; i++) seats.push({ guest: g, lead: i === 0 });
  const filled = seats.length;
  const drawn = Math.min(capacity, MAX_DRAWN);
  while (seats.length < drawn) seats.push({});
  const shown = seats.slice(0, drawn);
  const hidden = capacity - drawn;

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", (ctx) => {
        gsap.from(".seat.is-filled", {
          scale: 0,
          opacity: 0,
          duration: 0.45,
          ease: "back.out(2.2)",
          stagger: { each: Math.min(0.04, 1.4 / Math.max(1, filled)) },
          delay: 0.2,
        });
        gsap.from(".seat.is-empty", { opacity: 0, duration: 0.6, stagger: 0.004 });
        gsap.from(".wait-party", { x: 20, opacity: 0, duration: 0.5, stagger: 0.1, delay: 0.8, ease: "power2.out" });
        gsap.from(".seatbar-fill", { scaleX: 0, transformOrigin: "left center", duration: 1.2, ease: "power3.out", delay: 0.2 });
        return failsafe(ctx, 3000);
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [guests, capacity] },
  );

  const pct = capacity > 0 ? Math.min(100, (filled / capacity) * 100) : 0;

  return (
    <div className="seatmap" ref={root}>
      <div className="seatmap-head">
        <div>
          <strong className="seatmap-n">
            {filled}
            <span>/{capacity}</span>
          </strong>
          <span className="muted"> seats filled</span>
        </div>
        <div className="legend">
          <span><i className="seat is-filled is-vip" /> VIP party</span>
          <span><i className="seat is-filled" /> Guest party</span>
          <span><i className="seat is-empty" /> Free</span>
        </div>
      </div>
      <div className="seatbar" aria-hidden>
        <div className="seatbar-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="seat-grid" style={{ ["--seat" as string]: capacity <= 12 ? "40px" : capacity <= 40 ? "28px" : capacity <= 100 ? "22px" : "16px" }} role="img" aria-label={`${filled} of ${capacity} seats filled`}>
        {shown.map((s, i) => (
          <i
            key={i}
            className={`seat ${s.guest ? "is-filled" : "is-empty"} ${s.guest?.vip ? "is-vip" : ""} ${s.lead ? "is-lead" : ""}`}
            title={s.guest ? `${s.guest.guest_id}${s.guest.name ? ` · ${s.guest.name}` : ""}${s.lead ? "" : " (plus-one)"}` : "Free seat"}
          />
        ))}
      </div>
      {hidden > 0 && <p className="muted small">+ {hidden} more free seats not drawn.</p>}

      {waitlisted.length > 0 && (
        <div className="waitlist">
          <span className="waitlist-label">Waitlist — outside the room</span>
          <div className="waitlist-row">
            {waitlisted.map((g) => (
              <div className="wait-party" key={g.guest_id} title={g.note}>
                <span className="mono">{g.guest_id}</span>
                <span className="wait-seats">
                  {Array.from({ length: 1 + g.plus_ones }).map((_, i) => (
                    <i key={i} className="seat is-wait" />
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
