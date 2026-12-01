# Voiceover script (≈5½ minutes)

> Read at a relaxed pace (~140 words a minute). **[Brackets]** are on-screen actions. Start the live run (section 6) about a minute before you reach it.

---

**0:00 – 0:20 · The problem**
**[Headcount tab, address bar visible.]**
"Basil and Brass runs about fifteen dinners a month. Today someone emails every guest, chases the ones who don't reply and keeps a tally in a spreadsheet. One event in three ends up with the wrong headcount, and the caterer over-orders by forty to sixty thousand rupees. This app fixes that. The host uploads the guest list and gets back a reliable headcount and dietary summary. Nobody chases anyone."

**0:20 – 0:40 · The official template**
**[Demo tab → "Official template example" → Run.]**
"Here's the template exactly as provided: one guest, Neha, a VIP. In this mode the whole RSVP window runs instantly on a simulated clock and shows every email. She gets the invitation, then two reminders. She never replies, so she isn't counted, and the host gets a separate escalation email. Then the one Final headcount: G001, NO_REPLY, zero. Dietary: None. Every subject starts with the event ID."

**0:40 – 1:50 · A realistic event**
**[Full scenario → Run. Point to the banner.]**
"Now a realistic event: ten guests, eight seats, three VIPs, replies in plain English. The banner shows Google Gemini read the replies."
**[Point to the stat tiles, the Final headcount email, then Needs your attention.]**
"Seven of eight seats are filled. Here's the email the host gets, ready to copy, and a short list of what the host should look at before calling the caterer."
**[Scroll the guest list; point to each guest as you mention them.]**
"Neha's bringing her wife and they're both vegetarian: two seats, two vegetarian meals. Priya said 'maybe, let me check', so she got exactly one clarification email. She was still unsure, so she isn't counted. Sanjay's bringing two colleagues and one is Jain: three seats, one Jain meal, because dietary needs are counted per person, not per party. Kavita asked us to stop emailing her, and she gets nothing more. Arjun is a VIP who replied late, but VIPs are seated first. Meera wants three seats, but only two are left when her turn comes, so she's waitlisted and told so clearly. Ananya replied later but needs one seat, and she still fits. Vikram, a silent VIP, is escalated to the host."

**1:50 – 2:10 · The outbox**
**[Expand Full outbox and scroll.]**
"These are all twenty-six emails: invitations, reminders only to people who hadn't replied, one clarification, confirmations, the waitlist notice, the escalation and the final headcount. Declined and opted-out guests get nothing after the first email. There's no caterer anywhere. The system talks only to guests and the host, and the host is the human check before anything reaches the caterer."

**2:10 – 2:40 · A tricky reply**
**[Custom run: switch on "Type them here", add the reply below, upload the template, Get the headcount.]**
"I can also type a reply myself: 'coming with my wife and our two kids, the kids are allergic to peanuts'. That's four seats and two nut allergies, not four. If the AI is ever unavailable, keyword rules take over with the same kind of answer, so the app never breaks."

**2:40 – 4:10 · Real email, real replies**
**[Live email tab. Point to "What's connected".]**
"That was the simulated clock. This is live email mode, using the same rules engine with real email. Gmail is connected, and each event is saved in the same Gmail account."
**[Upload your edited live demo template → Send invitations. Switch to Gmail.]**
"Five guests, four seats, reminders every two minutes, and RSVPs close after six. The invitations have just arrived in my inbox."
**[Reply as Priya, Neha, Rohan and Kavita; switch back to the dashboard.]**
"I'll reply as the guests. Priya's bringing two friends. Neha, a VIP, is coming with her husband, who's vegetarian. Rohan says maybe. Kavita asks us to stop emailing her. On the dashboard each reply appears with Gemini's reading: who's coming, how many, and dietary needs."
**[Show Rohan's clarification email; reply "Sorry, I can't make it after all."]**
"Rohan got exactly one clarification email, and now he's declined. Arjun, our other VIP, hasn't replied, so he's had a reminder at two minutes and another at four."

**4:10 – 4:30 · Window closes**
**[At six minutes, or click Close RSVPs now. Open the Final headcount email in Gmail.]**
"When the window closes, the rules decide the seats. Neha is seated first because she's a VIP. Priya replied first, but her party of three no longer fits in four seats, so she gets a waitlist email. Arjun is escalated to the host. And here's the one Final headcount email: Neha attending with two, the others declined, waitlisted or no reply, total two, one vegetarian."

**4:30 – 4:50 · After the window: host tools**
**[Scroll to the Catering planner. Click Download CSV. Then Cancel seat on Neha, Promote on Priya; switch to Gmail.]**
"The catering planner gives the host the numbers for the caterer: seated guests, free seats, dietary needs and a suggested guarantee, and it downloads as a spreadsheet. Plans change, so after RSVPs close the host can still adjust. Say Neha can't come after all: I cancel her seat. Now Priya's party of three fits, so I promote her. Priya gets a confirmation email, and the host gets an updated headcount in exactly the same format."

**4:50 – 5:05 · Bad files**
**[Demo tab → "Guest without email" → Run; then "No host email" → Run.]**
"Bad files are caught before anything goes out. A guest with no email: the error names the guest and the row, and the host gets a 'Guest list problem – nothing sent to guests' email. With no host email there's nobody to tell, so the error stays on screen. Either way, zero emails go to guests."

**5:05 – 5:20 · Close**
**[Optional curl; then the GitHub repo and the Vercel deployment.]**
"The same engine is available as an API that returns the headcount as JSON, which is what an automated test uses. The code is in a public GitHub repo, and Vercel deploys straight from it. Upload the guest list, and the headcount is right."
