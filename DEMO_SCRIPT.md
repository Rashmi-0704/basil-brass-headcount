# Demo script (≈5½ minutes)

## Before you record

- **Live email file.** Download `07_live_demo_template.xlsx` from the **Demo** tab. Replace `YOURNAME` with your Gmail name in all six addresses (five guests plus the host, e.g. `yourname+neha@gmail.com`). Gmail delivers all of them to your one inbox.
- **Tabs to open:**
  1. the live site: https://basil-brass-rsvp-headcount.vercel.app (show the address bar; there's no login);
  2. your Gmail inbox;
  3. the GitHub repo;
  4. the Vercel project.
- **Terminal:** ready for one `curl` call (optional).
- **Live email first.** Start the live run (step 6) about 1 minute before you reach that part of the recording. It runs for 6 minutes and the Live email page must stay open.

## Shots

| # | Time | Show | Point to make |
|---|---|---|---|
| 1 | 0:00–0:20 | **Headcount** tab | The problem: the headcount is wrong 1 event in 3, and the caterer over-orders by ₹40–60k. The front page is just: upload the guest list, get the headcount. |
| 2 | 0:20–0:40 | **Demo** tab → **Official template example** → **Run** | The brief's template works unchanged. Silent VIP → `[EV-01] ESCALATION [G001]`; Final headcount `G001 \| NO_REPLY \| 0`, `Dietary requirements: None`. |
| 3 | 0:40–1:50 | **Full scenario** → **Run** | Banner: replies read by Google Gemini. **7 of 8 seats.** Final headcount email with Copy. *Needs your attention*: escalated VIP, unclear-then-not-attending, waitlist, opted out. Guest list: G001 wife, both veg → 2 seats, Vegetarian ×2; G003 maybe → one clarification → still unsure → DECLINED; G005 two colleagues, one Jain → 3 seats, Jain ×1; G006 "stop emailing me" → nothing more; G004 VIP replied late but seated first, gluten-free; G007 party of 3 waitlisted, while G009 (party of 1, later) still fits; G008 silent VIP → escalation. |
| 4 | 1:50–2:10 | **Full outbox** | 26 emails. Every subject starts with `[EV-02]`. Declined and opted-out guests get nothing after the invitation. No caterer anywhere. |
| 5 | 2:10–2:40 | **Custom run**: switch on "Type them here", add `G001 · 5 · Yes, coming with my wife and our two kids, the kids are allergic to peanuts`, upload the template, **Get the headcount** | **4 seats**, **Nut allergy: 2**: dietary needs are counted per person, not per party. |
| 6 | 2:40–4:10 | **Live email** tab: the *What's connected* panel (Gmail connected, storage, Gemini), upload your edited `07_live_demo_template.xlsx` → **Send invitations** | Real emails from your Gmail. Then, from your inbox, reply as: **Priya** "Yes! Coming with two friends." → **Neha** (VIP) "Yes, with my husband. He's vegetarian." → **Rohan** "Maybe, let me check" → **Kavita** "Please stop emailing me." → after Rohan's clarification email arrives, **Rohan** "Sorry, I can't make it after all." Leave **Arjun** (VIP) silent. Show replies appearing on the dashboard with Gemini's reading, the clarification to Rohan, reminders to Arjun at 2 and 4 minutes, and the countdown. |
| 7 | 4:10–4:30 | At 6 minutes (or **Close RSVPs now**): the Final headcount in your inbox | Neha seated first as a VIP (2 seats); Priya replied first but her party of 3 no longer fits in 4 seats → waitlist email; `[EV-07] ESCALATION [G004]` for Arjun. Final headcount: `G001 \| ATTENDING \| 2`, `G002 \| DECLINED \| 0`, `G003 \| WAITLISTED \| 0`, `G004 \| NO_REPLY \| 0`, `G005 \| DECLINED \| 0`, `Total headcount (including plus-ones): 2`, `Vegetarian: 1`. |
| 7b | 4:30–4:50 | **Catering planner** on the Live email page, then **Cancel seat** on Neha → **Promote** Priya | Planner: seated, free seats, dietary, suggested guarantee, **Download CSV**. Neha cancels → 4 seats free → Priya's party of 3 now fits → Promote. Gmail: Priya gets "Good news: you're confirmed", the host gets `[EV-07] Final headcount (updated)` with `G003 \| ATTENDING \| 3`. |
| 8 | 4:50–5:05 | **Demo** tab → **Guest without email** → **Run**, then **No host email** | Red banner; the error names the guest and row; host notification `[EV-05] Guest list problem - nothing sent to guests`; with no host email the error stays on screen. Zero guest emails. |
| 9 | 5:05–5:20 | (Optional) terminal `curl -F file=@02_full_scenario_with_replies.xlsx https://basil-brass-rsvp-headcount.vercel.app/api/process`; then the GitHub repo and the Vercel deployment | Same engine as an API: JSON out, which is what the grading script uses. Public repo; Vercel deploys from it (same commit). |

**After recording:** upload the video as "Anyone with the link can view" (or Unlisted on YouTube) and open it in a private window to check.
