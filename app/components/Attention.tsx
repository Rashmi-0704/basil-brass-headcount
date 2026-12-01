"use client";

import type { SimulationResult } from "@/lib/types.ts";
import { Icon } from "./ui";

type Tone = "bad" | "warn" | "info";
interface Item {
  tone: Tone;
  title: string;
  who: string[];
  hint: string;
}

const label = (g: { guest_id: string; name: string }) => (g.name ? `${g.name} (${g.guest_id})` : g.guest_id);

/** Things a human host should look at before calling the caterer. Read-only: it never changes the emails. */
export function buildAttention(result: SimulationResult): Item[] {
  const items: Item[] = [];
  const byId = new Map(result.guests.map((g) => [g.guest_id, g]));

  const escalated = result.escalations
    .map((e) => byId.get(e.guest_id ?? "") ?? result.guests.find((g) => e.subject.endsWith(`[${g.guest_id}]`)))
    .filter((g): g is NonNullable<typeof g> => !!g);
  if (escalated.length)
    items.push({
      tone: "bad",
      title: `${escalated.length} VIP${escalated.length > 1 ? "s" : ""} escalated to you`,
      who: escalated.map(label),
      hint: "Not counted in the headcount. Call them personally if you want to hold a seat.",
    });

  const allergies = result.guests
    .filter((g) => g.status === "ATTENDING" && g.dietary.some((d) => /allerg/i.test(d)))
    .map((g) => `${label(g)}: ${[...new Set(g.dietary.filter((d) => /allerg/i.test(d)))].join(", ")}`);
  if (allergies.length)
    items.push({
      tone: "bad",
      title: "Allergies at the table",
      who: allergies,
      hint: "Pass these to the kitchen by name, not just as a count.",
    });

  const unclear = result.guests.filter((g) => g.status === "DECLINED" && g.clarification_sent && !g.vip && /unclear|did not answer|clarification/i.test(g.note));
  if (unclear.length)
    items.push({
      tone: "warn",
      title: "Counted as not attending after an unclear reply",
      who: unclear.map(label),
      hint: "They got one clarification email and never gave a clear yes or no.",
    });

  const waitlisted = result.guests.filter((g) => g.status === "WAITLISTED");
  if (waitlisted.length)
    items.push({
      tone: "warn",
      title: "On the waitlist",
      who: waitlisted.map((g) => `${label(g)}: party of ${1 + g.plus_ones}`),
      hint: "If someone cancels, these are next in line, in this order.",
    });

  const late = result.guests.filter((g) => g.replies.some((r) => r.intent === "ignored" && /after/i.test(r.handling ?? "")));
  if (late.length)
    items.push({
      tone: "info",
      title: "Replied after the window closed",
      who: late.map(label),
      hint: "Their late reply was not used. You may want to read it.",
    });

  const dnc = result.guests.filter((g) => g.do_not_contact);
  if (dnc.length)
    items.push({
      tone: "info",
      title: "Asked not to be emailed",
      who: dnc.map((g) => `${label(g)}: ${g.status.toLowerCase().replace("_", " ")}`),
      hint: "No further emails go to them, including confirmations and waitlist notices.",
    });

  return items;
}

export function AttentionCard({ result }: { result: SimulationResult }) {
  const items = buildAttention(result);
  return (
    <section className="card attention reveal" aria-label="Needs your attention">
      <div className="card-title">
        <Icon.Shield size={18} /> Needs your attention
        <span className="attn-count">{items.length || "All clear"}</span>
      </div>
      {items.length === 0 ? (
        <p className="muted">Nothing to review: every guest gave a clear answer and nobody was escalated.</p>
      ) : (
        <ul className="attn-list">
          {items.map((it) => (
            <li key={it.title} className={`attn attn-${it.tone}`}>
              <span className="attn-dot" aria-hidden />
              <div>
                <strong>{it.title}</strong>
                <div className="attn-who">
                  {it.who.map((w) => (
                    <span key={w} className="attn-tag">
                      {w}
                    </span>
                  ))}
                </div>
                <p className="muted small">{it.hint}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
