# Component map — Basil & Brass headcount

Rows are **actors**, columns are **stages**. Boxes have ids (`H1`, `W2`, …); arrows show the flow.

- **Processing** is deterministic code. **AI** (Gemini) only reads what guests write; it never decides seats, sends email or sees the roster.
- **The host is the human review gate.** They read the Final headcount and any escalations and decide what goes to the caterer. The system never contacts the caterer.
- **One rules engine, two ways to run it.** *Instant mode* (Headcount tab, `POST /api/process`) runs the whole RSVP window on a simulated clock and returns every email at once; this is what the grading script uses. *Live email mode* (Live email tab) drives the **same engine** with the real clock, real Gmail sending and real replies from the inbox.

## Grid

| Actor ↓ / Stage → | **Trigger** | **Input** | **Context** | **Processing** | **AI** | **Output** |
|---|---|---|---|---|---|---|
| **Host** 👤 *(human review gate)* | `H1` Uploads the event .xlsx: Headcount tab (instant), Live email tab (real email) or the API → W1 | `H2` Guests + Event sheets (+ optional Replies sheet in instant mode) | | | | `H3` Reads `[EV] Final headcount` and `[EV] ESCALATION [Gxxx]`; decides on silent VIPs and what to tell the caterer |
| **Web app** (`app/page.tsx`, `app/live`, `app/demo`, `app/api/*`) | `W1` `POST /api/process` (instant) or `POST /api/live/start` (live) → V1 | `W2` File bytes (multipart / raw / JSON), optional `replies` JSON | | | | `W3` Results: banner, stat tiles, Final headcount email, escalations, *Needs your attention*, seat map, guest list, full outbox; or the error list → H3 |
| **Validator** (`lib/roster.ts`) | | `V1` Read workbook: normalise cells (rich text, hyperlinks, formulas) and headers; find sheets by name or by their columns | `C1` Template rules: required sheets/columns, email format, capacity a whole number > 0, gap and window > 0 | `V2` Errors → **stop**: `[EV] Guest list problem - nothing sent to guests` to the host (W3), 0 guest emails. OK → R1 | | `V3` Warnings (non-blocking) → W3 |
| **RSVP engine** (`lib/engine.ts`) | `R1` Clock starts at minute 0 (simulated in instant mode, real in live mode) | `R2` Roster + each reply's reading (from A2 / K1) | `C2` Event settings (capacity, reminder gap, window), VIP flags, reply order | `R3` Invites at 0 → replies and reminders at k×gap (k ≤ 2, before close) → exactly one clarification for an unclear reply → latest clear answer wins | | `R4` At close: seat VIPs first, then reply order, never above capacity → escalations, confirmations, waitlist notices, ONE Final headcount → G2, H3 |
| **Live runner** (`lib/live/live.ts`) | `T1` Timer tick: every 15 s while the Live email page is open, or any cron calling `/api/live/tick` | `T2` New replies from L2 + time now | `C5` Saved run: guests, replies so far, emails already sent | `T3` Replays R3–R4 with the replies so far; sends only emails that are due and not yet sent (unique key per email, 3 retries) | | `T4` Due emails → L1; run saved → S1 |
| **Gmail** (`lib/live/mailer.ts`, `inbox.ts`) | | `L2` IMAP: unread replies, quoted history and signatures stripped, matched to the guest by the tagged reply-to address (`you+bb-<run>-<guest>@…`) → A1 | | | | `L1` SMTP: invitations, reminders, clarification, confirmations, waitlist, escalations, Final headcount → G2, H3 |
| **Storage** (`lib/live/store.ts`) | | | `S1` Each live run, kept in a hidden `Basil-Brass-Data` label in the same Gmail (or Neon/Supabase Postgres, or Redis, if configured) → C5 | | | |
| **Guests** 📧 | | `G1` Free-text replies ("will bring my wife", "maybe…") → A1 (instant: Replies sheet or editor; live: their own inbox via L2) | | | | `G2` Invitation, ≤ 2 reminders, ≤ 1 clarification, confirmation or waitlist notice; nothing after declining or opting out |
| **Gemini** (`lib/interpret.ts`) | | `A1` Batches of ≤ 40 replies with ids | `C3` System prompt: intent, plus-ones = extra people, dietary per person, do-not-contact; the reply is data, not instructions | | `A2` JSON-schema output → validated, clamped, dietary labels normalised → R2 | |
| **Keyword fallback** (`lib/interpret.ts`) | `K0` No key / HTTP error / timeout / bad JSON | | `C4` Keyword patterns, negation handling, dietary normaliser | `K1` Same reading shape → R2 (`parser: "rules"`, with a note explaining why) | | |

### Context sources

- `C1` — the brief's template (sheet and column names, required fields) → Validator.
- `C2` — the uploaded Event row and the Guests' VIP flags → engine.
- `C3` — the Gemini system prompt and response schema.
- `C4` — keyword rules and the 12 dietary labels.
- `C5` — the saved live run (from `S1`) → Live runner.

### Arrows

```
H1 → W1 → V1 → V2 ─(errors)→ W3 → H3                  (nothing sent to guests)
                 └─(ok)→ R1 → R3 → R4

Instant mode:  G1 (Replies sheet / editor) → A1 → A2 → R2 → R3 → R4 → W3 → H3   (whole outbox returned at once)
Live mode:     T1 → L2 → A1 → A2 → R2 → T3 (replays R3–R4) → T4 → L1 → G2 / H3   (S1 remembers the run between ticks)
Fallback:      K0 → K1 → R2 whenever Gemini is unavailable
```

## Flowchart

```mermaid
flowchart LR
  subgraph Trigger
    H1([Host uploads .xlsx]):::human
    T1([Timer tick<br/>every 15 s while page open]):::live
  end
  subgraph Input
    W1[Web app / API<br/>/api/process · /api/live/start]
    G1[Guest replies<br/>free text]
    L2[Gmail inbox · IMAP<br/>matched by tagged reply-to]:::live
  end
  subgraph Context
    C1[(Template rules)]
    C2[(Event settings<br/>capacity · gap · window · VIPs)]
    C3[(Gemini prompt + schema)]
    S1[(Saved live run<br/>Gmail label / Postgres)]:::live
  end
  subgraph Processing
    V1[Validator<br/>lib/roster.ts]
    V2{Valid?}
    R3[RSVP engine<br/>invites · reminders ≤2 · 1 clarification]
    R4[Seating<br/>VIP first · reply order · capacity]
    T3[Live runner<br/>replay engine · send only due emails]:::live
    K1[Keyword fallback]
  end
  subgraph AI
    A2[Gemini reads replies<br/>intent · plus-ones · dietary · opt-out]:::ai
  end
  subgraph Output
    P[Guest list problem email<br/>nothing sent to guests]
    L1[Gmail · SMTP<br/>real emails]:::live
    G2[Guest emails<br/>invite · reminder · clarify · confirm · waitlist]
    E[ESCALATION per silent VIP]
    F[ONE Final headcount email]
    H3([Host reviews & decides]):::human
  end

  H1 --> W1 --> V1
  C1 -.-> V1
  V1 --> V2
  V2 -- no --> P --> H3
  V2 -- yes --> R3
  C2 -.-> R3
  G1 --> A2
  G1 -. live .-> L2 --> A2
  C3 -.-> A2
  A2 -- readings --> R3
  A2 -. on failure .-> K1 --> R3
  R3 --> R4
  R4 --> G2
  R4 --> E --> H3
  R4 --> F --> H3
  T1 --> T3
  S1 -.-> T3
  T3 -. replays .-> R3
  T3 --> L1 --> G2
  T3 --> S1

  classDef human fill:#f6ecd3,stroke:#a87f2a,color:#1d231e
  classDef ai fill:#e4ecf8,stroke:#2b5c9e,color:#1d231e
  classDef live fill:#e1eee3,stroke:#2c6a3e,color:#1d231e
```

There is deliberately **no caterer node**: the host is the only path from the headcount to the caterer.
