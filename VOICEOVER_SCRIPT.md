# Voiceover script (≈4 minutes)

> Read at a relaxed pace (~140 words/minute). **[Brackets]** are on-screen actions.

---

**0:00 – 0:20 · The problem**
**[Live site open, address bar visible.]**
"Basil and Brass runs about fifteen dinners a month. Today someone emails every guest, chases the ones who don't reply and keeps a tally in a spreadsheet. One event in three ends up with the wrong headcount, and the caterer over-orders by forty to sixty thousand rupees. This app fixes that: the host uploads the guest list, and gets back a reliable headcount and dietary summary. Nobody chases anyone."

**0:20 – 0:50 · The official template**
**[Click "Official template example", click Run.]**
"Here's the template exactly as provided. One guest, Neha, a VIP. Real email and a forty-five minute wait can't be graded, so the whole RSVP window runs instantly on a simulated clock and shows every email. She gets the invitation asking the three questions, then two reminders, fifteen minutes apart. She never replies, so she's not counted, and the host gets a separate escalation email. Then the one Final headcount email: G001, NO_REPLY, zero. Dietary: None. Every subject starts with the event ID."

**0:50 – 2:00 · A realistic event**
**[Click "Full scenario", Run. Hover the banner.]**
"Now a real-looking event: ten guests, eight seats, three VIPs, and replies in plain English. The banner shows Google Gemini read the replies."
**[Point to the stat tiles, then the final headcount email.]**
"Seven of eight seats are filled. Here's the email the host gets, ready to copy."
**[Scroll to the guest table, point to each row as you mention it.]**
"Neha's bringing her wife and says they're both vegetarian: two seats, two vegetarian meals. Priya said 'maybe, let me check', so she got exactly one clarification email. She was still unsure, so she isn't counted. Sanjay's bringing two colleagues and one of them is Jain: three seats, but just one Jain meal, because the AI counts dietary needs per person, not per party. Kavita asked us to stop emailing her, and she gets nothing more. Arjun is a VIP who replied late, but VIPs are seated first. Meera wants three seats, but only two are left when her turn comes, so she's waitlisted and told so clearly. Ananya replied later but needs one seat, and she still fits. Vikram, a silent VIP, is escalated to the host."

**2:00 – 2:30 · The outbox**
**[Expand Full outbox and scroll.]**
"This is everything the system sent: invitations, reminders only to people who hadn't replied, one clarification, confirmations, the waitlist email, the escalation and the final headcount. Declined and opted-out guests get nothing after the first email. And there is no caterer anywhere: the system talks only to guests and the host. The host is the human check before anything reaches the caterer."

**2:30 – 3:00 · Tricky replies**
**[Open the reply editor, tick the box, add: G001 · 5 · "Yes, coming with my wife and our two kids, the kids are allergic to peanuts". Load the template, Run.]**
"I can also type replies myself. 'Coming with my wife and our two kids, the kids are allergic to peanuts.' That's three extra people, four seats, and two nut allergies, not four. If the AI is ever unavailable, a keyword-rules fallback gives the same kind of output, so the app never breaks."

**3:00 – 3:30 · Bad files**
**[Load "Invalid: guest without email", Run. Then "Invalid: no host email", Run.]**
"Bad files are caught before anything goes out. A guest with no email: the error names the guest and the row, and the host gets a 'Guest list problem – nothing sent to guests' email. With no host email there's nobody to tell, so the error stays on screen. Either way, zero emails go to guests."

**3:30 – 3:50 · The API**
**[Terminal: run the curl command; scroll the JSON.]**
"The same engine is available as an API. You post the Excel file and get the headcount, escalations and full outbox back as JSON. That's what an automated test script would use."

**3:50 – 4:00 · Close**
**[Show the GitHub repo, then the Vercel deployment.]**
"The code is in a public GitHub repo, and Vercel deploys straight from it. Upload the guest list and the headcount is right."
