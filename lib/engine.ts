// The RSVP simulation. Runs the whole timeline instantly on a virtual clock (minute 0 = upload)
// and returns every email the system would send.
import type {
  Email,
  EmailType,
  GuestResult,
  GuestStatus,
  Interpretation,
  Parser,
  ReplyRecord,
  Roster,
  RosterIssue,
  SimulationResult,
} from "./types.ts";

type State = "none" | "attending" | "declined" | "opt_out" | "awaiting" | "unclear";

interface GuestState {
  replied: boolean;
  state: State;
  plus_ones: number;
  dietary: string[];
  attendKey: [number, number] | null;
  firstReplyMinute: number | null;
  lastStateMinute: number | null;
  dnc: boolean;
  reminders: number;
  clarSent: boolean;
  lateReplies: number[];
  replies: ReplyRecord[];
}

export interface SimulateOptions {
  startedAt?: Date;
  parser?: Parser;
  model?: string | null;
  parser_note?: string;
  warnings?: RosterIssue[];
}

/** The exact Final headcount body: one line per guest in roster order, total, dietary counts of seated guests. */
export function buildFinalHeadcount(results: Pick<GuestResult, "guest_id" | "status" | "seats" | "dietary">[]) {
  const lines = results.map((r) => `${r.guest_id} | ${r.status} | ${r.seats}`);
  const total = results.reduce((a, r) => a + r.seats, 0);
  const counts: Record<string, number> = {};
  for (const r of results) {
    if (r.status !== "ATTENDING") continue;
    for (const d of r.dietary) counts[d] = (counts[d] ?? 0) + 1;
  }
  const dietary = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  const dietLines = Object.keys(dietary).length ? Object.entries(dietary).map(([k, v]) => `${k}: ${v}`) : ["None"];
  const body = [...lines, `Total headcount (including plus-ones): ${total}`, "Dietary requirements:", ...dietLines].join("\n");
  return { lines, total, dietary, body };
}

function fmtMin(m: number): string {
  return Number.isInteger(m) ? String(m) : m.toFixed(1);
}

/**
 * @param roster validated roster
 * @param interpretations one per roster.replies entry (same index)
 */
export function simulate(roster: Roster, interpretations: Interpretation[], opts: SimulateOptions = {}): SimulationResult {
  const { event, guests } = roster;
  const start = opts.startedAt ?? new Date();
  const startMs = start.getTime();
  const tag = `[${event.event_id}]`;
  const window = event.rsvp_window_minutes;
  const gap = event.reminder_gap_minutes;
  const capacity = event.venue_capacity;
  const emails: Email[] = [];
  const at = (minute: number) => new Date(startMs + minute * 60_000).toISOString();

  const send = (minute: number, to: string, subject: string, body: string, type: EmailType, guest_id?: string) => {
    emails.push({ minute, at: at(minute), to, subject: `${tag} ${subject}`, body, type, ...(guest_id ? { guest_id } : {}) });
  };

  const st = new Map<string, GuestState>();
  for (const g of guests) {
    st.set(g.guest_id, {
      replied: false,
      state: "none",
      plus_ones: 0,
      dietary: [],
      attendKey: null,
      firstReplyMinute: null,
      lastStateMinute: null,
      dnc: false,
      reminders: 0,
      clarSent: false,
      lateReplies: [],
      replies: [],
    });
  }
  const greet = (name: string) => `Dear ${name || "Guest"},`;
  const closeTime = at(window);

  // ---- t = 0: invite everyone ----
  for (const g of guests) {
    send(
      0,
      g.email,
      `You're invited: ${event.event_name} - please RSVP`,
      [
        greet(g.name),
        "",
        `You are invited to ${event.event_name}, hosted by Basil & Brass Events.`,
        "",
        "Please reply to this email and tell us:",
        "1. Are you coming?",
        "2. Are you bringing anyone? If so, how many people?",
        "3. Do you or your guests have any dietary requirements (e.g. vegetarian, Jain, vegan, allergies)?",
        "",
        `RSVPs close in ${fmtMin(window)} minutes (${closeTime}).`,
        "If we don't hear from you, we'll send at most two reminders. With no reply by the time RSVPs close, you'll be recorded as \"no reply\" and won't have a seat.",
        "If you would rather not receive emails about this event, just reply \"stop\".",
        "",
        "Warm regards,",
        "Basil & Brass Events",
      ].join("\n"),
      "invite",
      g.guest_id,
    );
  }

  // ---- Timeline ----
  type Ev = { minute: number; kind: 0 | 1; order: number; replyIdx?: number; k?: number };
  const timeline: Ev[] = [];
  roster.replies.forEach((r, i) => timeline.push({ minute: r.minute, kind: 0, order: r.order, replyIdx: i }));
  for (let k = 1; k <= 2; k++) {
    if (k * gap < window) timeline.push({ minute: k * gap, kind: 1, order: k, k });
  }
  timeline.sort((a, b) => a.minute - b.minute || a.kind - b.kind || a.order - b.order);

  const guestById = new Map(guests.map((g) => [g.guest_id, g]));

  for (const ev of timeline) {
    if (ev.kind === 1) {
      const k = ev.k as number;
      for (const g of guests) {
        const s = st.get(g.guest_id)!;
        if (s.replied || s.dnc || s.reminders >= 2) continue;
        s.reminders++;
        send(
          ev.minute,
          g.email,
          `Reminder ${s.reminders} of 2: please RSVP for ${event.event_name}`,
          [
            greet(g.name),
            "",
            `We haven't heard back from you about ${event.event_name}.`,
            "Please reply to let us know: are you coming, are you bringing anyone, and any dietary requirements?",
            "",
            `RSVPs close at ${closeTime} (minute ${fmtMin(window)}).`,
            "",
            "Basil & Brass Events",
          ].join("\n"),
          "reminder",
          g.guest_id,
        );
        void k;
      }
      continue;
    }

    const r = roster.replies[ev.replyIdx as number];
    const interp = interpretations[ev.replyIdx as number] ?? {
      intent: "unclear",
      plus_ones: 0,
      dietary: [],
      do_not_contact: false,
      reason: "No interpretation available.",
    };
    const g = guestById.get(r.guest_id);
    const s = st.get(r.guest_id);
    if (!g || !s) continue;
    const rec: ReplyRecord = {
      minute: r.minute,
      text: r.text,
      intent: interp.intent,
      plus_ones: interp.plus_ones,
      dietary: interp.dietary,
      do_not_contact: interp.do_not_contact,
      reason: interp.reason,
    };
    s.replies.push(rec);

    if (r.minute > window) {
      rec.intent = "ignored";
      rec.handling = `Arrived at minute ${fmtMin(r.minute)}, after the RSVP window closed (minute ${fmtMin(window)}) - ignored.`;
      s.lateReplies.push(r.minute);
      continue;
    }

    s.replied = true;
    if (s.firstReplyMinute === null) s.firstReplyMinute = r.minute;
    if (interp.do_not_contact) s.dnc = true;

    switch (interp.intent) {
      case "opt_out":
        s.state = "opt_out";
        s.lastStateMinute = r.minute;
        rec.handling = "Asked not to be contacted - counted as not attending, no more emails.";
        break;
      case "declined":
        s.state = "declined";
        s.lastStateMinute = r.minute;
        rec.handling = "Declined - will not be emailed again.";
        break;
      case "attending":
        // Queue position = when they (most recently) became attending. Updating
        // party size while already attending keeps their place.
        if (s.state !== "attending") s.attendKey = [r.minute, r.order];
        s.state = "attending";
        s.lastStateMinute = r.minute;
        s.plus_ones = interp.plus_ones;
        s.dietary = interp.dietary;
        rec.handling = `Attending with ${interp.plus_ones} extra (party of ${1 + interp.plus_ones}).`;
        break;
      case "unclear":
      default:
        if (s.state === "declined" || s.state === "opt_out") {
          rec.handling = "Already declined / opted out - unclear follow-up ignored.";
          break;
        }
        if (s.state === "attending") {
          rec.handling = "Unclear follow-up after a clear yes - keeping their earlier answer (attending).";
          break;
        }
        s.lastStateMinute = r.minute;
        if (!s.clarSent && !s.dnc) {
          s.clarSent = true;
          s.state = "awaiting";
          rec.handling = "Unclear - sent one clarification email.";
          send(
            r.minute,
            g.email,
            `Quick check: are you coming to ${event.event_name}?`,
            [
              greet(g.name),
              "",
              `Thanks for your reply about ${event.event_name}. We weren't sure whether you're coming:`,
              `  "${r.text.slice(0, 300)}"`,
              "",
              "Could you reply with a clear yes or no, how many people you're bringing (if any), and any dietary requirements?",
              `If we don't hear a clear answer before RSVPs close (${closeTime}), we'll count you as not attending.`,
              "",
              "Basil & Brass Events",
            ].join("\n"),
            "clarification",
            g.guest_id,
          );
        } else {
          s.state = "unclear";
          rec.handling = s.clarSent
            ? "Still unclear after the clarification - counted as not attending."
            : "Unclear, and they asked not to be contacted - counted as not attending.";
        }
        break;
    }
  }

  // ---- Close: allocate seats ----
  const attending = guests
    .filter((g) => st.get(g.guest_id)!.state === "attending")
    .sort((a, b) => {
      if (a.vip !== b.vip) return a.vip ? -1 : 1;
      const ka = st.get(a.guest_id)!.attendKey ?? [Infinity, Infinity];
      const kb = st.get(b.guest_id)!.attendKey ?? [Infinity, Infinity];
      return ka[0] - kb[0] || ka[1] - kb[1];
    });

  let remaining = capacity;
  const seated = new Map<string, number>();
  const waitlisted = new Map<string, number>(); // seats left when their turn came
  for (const g of attending) {
    const party = 1 + st.get(g.guest_id)!.plus_ones;
    if (party <= remaining) {
      seated.set(g.guest_id, party);
      remaining -= party;
    } else {
      waitlisted.set(g.guest_id, remaining);
    }
  }

  const results: GuestResult[] = guests.map((g) => {
    const s = st.get(g.guest_id)!;
    let status: GuestStatus;
    let seats = 0;
    let note: string;
    const replyAt = s.attendKey ? ` (replied at minute ${fmtMin(s.attendKey[0])})` : "";
    if (seated.has(g.guest_id)) {
      status = "ATTENDING";
      seats = seated.get(g.guest_id)!;
      note = `Seated: party of ${seats}${g.vip ? ", VIP priority" : ""}${replyAt}.`;
    } else if (waitlisted.has(g.guest_id)) {
      status = "WAITLISTED";
      const left = waitlisted.get(g.guest_id)!;
      note = `Wanted ${1 + s.plus_ones} seat${s.plus_ones ? "s" : ""}${replyAt} but only ${left} seat${left === 1 ? " was" : "s were"} left when their turn came - waitlisted.`;
    } else if (!s.replied) {
      status = "NO_REPLY";
      note = s.lateReplies.length
        ? `Replied only after the window closed (minute ${s.lateReplies.map(fmtMin).join(", ")}); not counted.`
        : `No reply before the window closed${s.reminders ? ` (${s.reminders} reminder${s.reminders > 1 ? "s" : ""} sent)` : ""}.`;
      if (g.vip) note += " VIP - not counted; host escalated.";
    } else {
      status = "DECLINED";
      switch (s.state) {
        case "declined":
          note = `Declined at minute ${fmtMin(s.lastStateMinute ?? 0)}.`;
          break;
        case "opt_out":
          note = "Asked not to be contacted - counted as not attending.";
          break;
        case "awaiting":
          note = "Unclear reply; no answer to the clarification email - counted as not attending.";
          break;
        case "unclear":
        default:
          note = s.clarSent
            ? "Still unclear after the clarification email - counted as not attending."
            : "Unclear reply (no clarification possible) - counted as not attending.";
          break;
      }
    }
    if (s.dnc && status !== "DECLINED") note += " Asked not to be contacted.";
    if (g.vip && status === "DECLINED" && (s.state === "awaiting" || s.state === "unclear")) note += " VIP - not counted; host escalated.";
    return {
      guest_id: g.guest_id,
      name: g.name,
      email: g.email,
      vip: g.vip,
      status,
      seats,
      plus_ones: status === "ATTENDING" || status === "WAITLISTED" ? s.plus_ones : 0,
      dietary: status === "ATTENDING" || status === "WAITLISTED" ? s.dietary : [],
      note,
      reminders_sent: s.reminders,
      clarification_sent: s.clarSent,
      do_not_contact: s.dnc,
      replies: s.replies,
    };
  });

  // ---- Close: escalations ----
  const escalations: Email[] = [];
  for (const r of results) {
    if (!r.vip) continue;
    const s = st.get(r.guest_id)!;
    const who = `VIP guest ${r.guest_id}${r.name ? ` (${r.name}, ${r.email})` : ` (${r.email})`}`;
    let lines: string[];
    if (r.status === "NO_REPLY") {
      lines = [
        `${who} has not replied to the invitation for ${event.event_name} and the RSVP window has now closed.`,
        `They received the invitation and ${r.reminders_sent} reminder${r.reminders_sent === 1 ? "" : "s"}.`,
      ];
    } else if (r.status === "DECLINED" && (s.state === "awaiting" || s.state === "unclear")) {
      // replied, but never gave a clear answer (a clear decline or opt-out is NOT escalated)
      const last = s.replies.filter((x) => x.intent !== "ignored").at(-1);
      lines = [
        `${who} replied to the invitation for ${event.event_name} but never gave a clear answer before the RSVP window closed.`,
        ...(last ? [`Their last reply (minute ${fmtMin(last.minute)}): "${last.text.slice(0, 300)}"`] : []),
        s.clarSent
          ? `We sent them one clarification email${s.state === "awaiting" ? " and they did not answer it" : " and their answer was still unclear"}.`
          : "They asked not to be contacted, so no clarification email was sent.",
      ];
    } else {
      continue;
    }
    send(
      window,
      event.host_email,
      `ESCALATION [${r.guest_id}]`,
      [
        "Hello,",
        "",
        ...lines,
        "",
        "They are NOT counted in the final headcount. This is your call: contact them directly if you want to hold a seat.",
        "",
        "Basil & Brass Events RSVP system",
      ].join("\n"),
      "escalation",
      r.guest_id,
    );
    escalations.push(emails[emails.length - 1]);
  }

  // ---- Close: tell guests their outcome ----
  for (const r of results) {
    const s = st.get(r.guest_id)!;
    if (s.dnc) continue;
    if (r.status === "ATTENDING") {
      send(
        window,
        r.email,
        `You're confirmed: ${event.event_name} (${r.seats} seat${r.seats === 1 ? "" : "s"})`,
        [
          greet(r.name),
          "",
          `Great news - your place at ${event.event_name} is confirmed for ${r.seats} ${r.seats === 1 ? "person" : "people"}.`,
          r.dietary.length ? `Dietary requirements noted: ${r.dietary.join(", ")}.` : "No dietary requirements noted.",
          "",
          "See you there!",
          "Basil & Brass Events",
        ].join("\n"),
        "confirmation",
        r.guest_id,
      );
    } else if (r.status === "WAITLISTED") {
      send(
        window,
        r.email,
        `You're on the waitlist for ${event.event_name}`,
        [
          greet(r.name),
          "",
          `Thank you for your RSVP to ${event.event_name}. Unfortunately the venue is full, so you (party of ${1 + r.plus_ones}) are on the WAITLIST and do not have a confirmed seat yet.`,
          "We will contact you if a seat becomes available. Please do not come unless we confirm a seat.",
          "",
          "Basil & Brass Events",
        ].join("\n"),
        "waitlist",
        r.guest_id,
      );
    }
  }

  // ---- Close: final headcount to host ----
  const { lines, total, dietary: dietarySorted, body } = buildFinalHeadcount(results);
  const subject = `${tag} Final headcount`;
  send(window, event.host_email, "Final headcount", body, "final_headcount");

  const count = (s: GuestStatus) => results.filter((r) => r.status === s).length;

  return {
    ok: true,
    event,
    guests: results,
    emails,
    escalations,
    final_headcount: {
      subject,
      to: event.host_email,
      body,
      lines,
      total_headcount: total,
      dietary: dietarySorted,
    },
    final_headcount_text: body,
    summary: {
      capacity,
      total_headcount: total,
      seats_left: capacity - total,
      attending: count("ATTENDING"),
      declined: count("DECLINED"),
      waitlisted: count("WAITLISTED"),
      no_reply: count("NO_REPLY"),
      vip_escalations: escalations.length,
      emails_sent: emails.length,
    },
    warnings: opts.warnings ?? [],
    parser: opts.parser ?? "rules",
    model: opts.model ?? null,
    ...(opts.parser_note ? { parser_note: opts.parser_note } : {}),
    started_at: start.toISOString(),
    closes_at: closeTime,
  };
}
