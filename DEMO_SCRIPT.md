# Demo script (≈4 minutes)

**Setup before recording**
- Open the live Vercel URL in a fresh browser window (no login; show the address bar).
- Have `BasilBrass_Input_Template.xlsx` and the samples from the page's "Sample files" list ready (Ctrl/⌘-click downloads them).
- Have a terminal ready for one `curl` call.
- Have the GitHub repo open in a second tab.

| # | Time | Show | Point to make |
|---|---|---|---|
| 1 | 0:00–0:20 | Landing page | The problem: wrong headcount 1 event in 3, ₹40–60k over-ordering. Upload → reliable headcount, nobody chases guests. |
| 2 | 0:20–0:50 | Click **Official template example** → **Run** | Template works unchanged. Outbox: invite, 2 reminders, `[EV-01] ESCALATION [G001]` (silent VIP), `[EV-01] Final headcount` with `G001 \| NO_REPLY \| 0`, `Dietary requirements: None`. |
| 3 | 0:50–2:00 | Click **Full scenario** → **Run** | Green banner: Gemini read the replies (model name). Stat tiles: 7/8 seats. Final headcount email (Copy button). Guest table: G001 wife + both veg → 2 seats, 2× Vegetarian; G003 maybe → clarification → still unsure → DECLINED; G005 two colleagues, one Jain → 3 seats, 1× Jain; G006 "stop emailing me" → no more emails; G004 VIP replied late but seated first; G007 party of 3 waitlisted while G009 (party of 1, later) still fits — greedy; G008 silent VIP → escalation. |
| 4 | 2:00–2:30 | Open **Full outbox** | Every subject starts with `[EV-02]`. Declined/opted-out guests get nothing after the invite. No caterer anywhere. |
| 5 | 2:30–3:00 | Reply editor: tick "use these replies", add `G001, 5, "Yes, coming with my wife and our two kids, the kids are allergic to peanuts"` → Run on the template | AI counts plus-ones = 3 and dietary = Nut allergy ×2 (per person, not the whole party). |
| 6 | 3:00–3:30 | Load **Invalid: guest without email**, then **Invalid: no host email** | Red banner, error names the guest and row; host notification preview `[EV-05] Guest list problem - nothing sent to guests`; with no host email the error stays on screen. Zero guest emails. |
| 7 | 3:30–3:50 | Terminal: `curl -F file=@02_full_scenario_with_replies.xlsx https://<app>/api/process` | Same engine over the API, JSON out — what the grading script uses. |
| 8 | 3:50–4:00 | GitHub repo tab, then Vercel deployment | Public repo; Vercel deploys from it (same commit). |

**Upload the video as "Anyone with the link can view"** (or Unlisted on YouTube) and check it in a private window.
