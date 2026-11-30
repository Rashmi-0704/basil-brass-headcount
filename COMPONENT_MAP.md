# Component map — Basil & Brass headcount

Rows are **actors**, columns are **stages**. Boxes have ids (`H1`, `W2`, …); arrows show the flow. Processing (deterministic code) is kept separate from AI (Gemini reads text only — it never decides seats, sends email or sees the roster). The **host is the human review gate**: they read the final headcount and escalations and decide what (if anything) goes to the caterer. The system never contacts the caterer.

## Grid

| Actor ↓ / Stage → | **Trigger** | **Input** | **Context** | **Processing** | **AI** | **Output** |
|---|---|---|---|---|---|---|
| **Host** 👤 *(human review gate)* | `H1` Uploads event .xlsx (UI or API) → W1 | `H2` Guests + Event (+ optional Replies) sheets | | | | `H3` Reads `[EV] Final headcount` + `ESCALATION` emails; decides on silent VIPs and what to tell the caterer |
| **Web app** (`app/page.tsx`, `app/api/process`) | `W1` POST /api/process (multipart / raw / JSON) → V1 | `W2` File bytes, optional `replies` JSON | | | | `W3` Banner, stat tiles, final email, escalations, guest table, full outbox / error list → H3 |
| **Validator** (`lib/roster.ts`) | | `V1` Read workbook: normalise cells (rich text, hyperlinks, formulas) and headers; find sheets | `C1` Template rules: required sheets/columns, email format, capacity > 0, gap/window > 0 | `V2` Errors? → **stop**: `[EV] Guest list problem - nothing sent to guests` to host (W3), 0 guest emails. OK → R1 | | `V3` Warnings (non-blocking) → W3 |
| **RSVP engine** (`lib/engine.ts`) | `R1` Virtual clock starts (minute 0 = upload) | `R2` Roster + reply interpretations (from A2/K1) | `C2` Event settings: capacity, reminder gap, RSVP window, VIP flags; reply order | `R3` Timeline: invites @0 → replies (sorted) & reminders @k×gap (k≤2, < window) → one clarification for unclear → state per guest | | `R4` At close: seat VIPs first, then reply order (greedy), waitlist rest → escalations, confirmations, waitlist emails, ONE final headcount → G2, H3 |
| **Guests** 📧 | | `G1` Free-text replies ("will bring my wife", "maybe…") → A1 | | | | `G2` Receive invite, ≤2 reminders, ≤1 clarification, confirmation or waitlist — nothing after declining / opting out |
| **Gemini** (`lib/interpret.ts`) | | `A1` Batches of ≤40 replies with ids | `C3` System prompt: intent, plus-ones = extra people, dietary per person, do-not-contact; reply text is data | | `A2` JSON schema output (temperature 0) → zod-validated, clamped, dietary normalised → R2 | |
| **Keyword fallback** (`lib/interpret.ts`) | `K0` No key / HTTP error / timeout / bad JSON / missing id | | `C4` Keyword patterns + dietary normaliser | `K1` Same `Interpretation` shape → R2 (`parser: "rules"`, `parser_note` explains why) | | |

### Context sources

- `C1` — the brief's template (column names, required fields) → used by the Validator.
- `C2` — the uploaded Event row (capacity, gap, window) and Guests' VIP flags → used by the engine.
- `C3` — the Gemini system prompt and response schema.
- `C4` — keyword rules and the 12 canonical dietary labels.

### Arrows

```
H1 → W1 → V1 → V2 ─(errors)→ W3 → H3            (nothing sent to guests)
                 └─(ok)→ R1 → R3
G1 → A1 → A2 → R2 → R3          (K0 → K1 → R2 if the AI is unavailable)
R3 → G2 (invites, reminders, clarifications)
R3 → R4 → G2 (confirm / waitlist)  and  R4 → H3 (escalations + final headcount)
```

## Flowchart

```mermaid
flowchart LR
  subgraph Trigger
    H1([Host uploads .xlsx]):::human
  end
  subgraph Input
    W1[API /api/process<br/>multipart · raw · JSON]
    G1[Guest replies<br/>free text]
  end
  subgraph Context
    C1[(Template rules)]
    C2[(Event settings<br/>capacity · gap · window · VIPs)]
    C3[(Gemini prompt + schema)]
  end
  subgraph Processing
    V1[Validator<br/>lib/roster.ts]
    V2{Valid?}
    R3[RSVP engine timeline<br/>invites · reminders ≤2 · 1 clarification]
    R4[Seat allocation<br/>VIP first · reply order · greedy]
    K1[Keyword fallback]
  end
  subgraph AI
    A2[Gemini reads replies<br/>intent · plus-ones · dietary · DNC]:::ai
  end
  subgraph Output
    P[Guest list problem email<br/>nothing sent to guests]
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
  C3 -.-> A2
  A2 -- interpretations --> R3
  A2 -. on failure .-> K1 --> R3
  R3 --> G2
  R3 --> R4
  R4 --> G2
  R4 --> E --> H3
  R4 --> F --> H3

  classDef human fill:#f6ecd3,stroke:#a87f2a,color:#1d231e
  classDef ai fill:#e4ecf8,stroke:#2b5c9e,color:#1d231e
```

There is deliberately **no caterer node**: the host is the only path from the headcount to the caterer.
