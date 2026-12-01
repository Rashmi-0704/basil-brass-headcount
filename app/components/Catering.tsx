"use client";

import { useState } from "react";
import { Icon } from "./ui";

export interface PlannerGuest {
  guest_id: string;
  name: string;
  email: string;
  vip: boolean;
  status: string;
  seats: number;
  plus_ones: number;
  dietary: string[];
  note: string;
  replied?: boolean;
}

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Download the report as CSV (opens in Excel / Sheets). Built in the browser; nothing is sent anywhere. */
export function downloadCsv(eventId: string, guests: PlannerGuest[], total: number, dietary: Record<string, number>) {
  const rows: unknown[][] = [
    ["guest_id", "name", "email", "vip", "status", "seats", "plus_ones", "dietary", "note"],
    ...guests.map((g) => [g.guest_id, g.name, g.email, g.vip ? "Yes" : "No", g.status, g.seats, g.plus_ones, [...new Set(g.dietary)].join("; "), g.note]),
    [],
    ["Total headcount (including plus-ones)", total],
    ...Object.entries(dietary).map(([k, v]) => [`Dietary: ${k}`, v]),
  ];
  const csv = "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${eventId}-headcount.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Numbers for the caterer: seated headcount, free seats, dietary breakdown and a suggested guarantee. */
export function CateringPlanner({
  eventId,
  guests,
  capacity,
  total,
  dietary,
  open = false,
}: {
  eventId: string;
  guests: PlannerGuest[];
  capacity: number;
  total: number;
  dietary: Record<string, number>;
  open?: boolean;
}) {
  const [rate, setRate] = useState(95);
  const guarantee = Math.ceil((total * rate) / 100);
  const waiting = open ? guests.filter((g) => g.replied === false) : [];
  const allergies = Object.entries(dietary).filter(([k]) => /allerg/i.test(k));
  return (
    <section className="card planner reveal" aria-label="Catering planner">
      <div className="card-head">
        <div className="card-title">
          <Icon.Chair size={18} /> Catering planner
        </div>
        <button type="button" className="btn btn-sm" onClick={() => downloadCsv(eventId, guests, total, dietary)}>
          <Icon.Download size={14} /> Download CSV
        </button>
      </div>
      <div className="planner-stats">
        <div>
          <b>{total}</b>
          <span>{open ? "seated so far" : "seated headcount"}</span>
        </div>
        <div>
          <b>{Math.max(0, capacity - total)}</b>
          <span>seats free</span>
        </div>
        <div>
          <b>{Object.keys(dietary).length}</b>
          <span>dietary types</span>
        </div>
        <div className="planner-guarantee">
          <b>{guarantee}</b>
          <span>suggested guarantee</span>
        </div>
      </div>
      <label className="planner-rate">
        <span className="small">
          Expected show-up rate: <b>{rate}%</b>
        </span>
        <input type="range" min={70} max={100} step={1} value={rate} onChange={(e) => setRate(Number(e.target.value))} aria-label="Expected show-up rate" />
        <span className="muted small">
          Caterers usually want a guaranteed number a few days out. {total} seated × {rate}% ≈ {guarantee} meals; adjust to your venue&apos;s history.
        </span>
      </label>
      <div className="planner-diet">
        {Object.keys(dietary).length === 0 ? (
          <span className="muted small">No dietary requirements among seated guests.</span>
        ) : (
          Object.entries(dietary).map(([k, v]) => (
            <span key={k} className={`attn-tag ${/allerg/i.test(k) ? "tag-allergy" : ""}`}>
              {k}: {v}
            </span>
          ))
        )}
      </div>
      {allergies.length > 0 && <p className="small bad-text">Allergies present: tell the kitchen by name (see the guest list).</p>}
      {open && waiting.length > 0 && (
        <p className="muted small">
          Still waiting on {waiting.length} guest{waiting.length > 1 ? "s" : ""}. These numbers are final only once RSVPs close.
        </p>
      )}
      <p className="muted small">This is for the host. The system never contacts the caterer.</p>
    </section>
  );
}
