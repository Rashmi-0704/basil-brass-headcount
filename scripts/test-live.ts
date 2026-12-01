// Live email mode tests: fake clock, fake inbox, dry-run mailer (no credentials), in-memory store.
// Run: DISABLE_AI=1 node --experimental-strip-types scripts/test-live.ts
import { rawFromJson } from "../lib/roster.ts";
import { runJson } from "../lib/run.ts";
import { advance, closeNow, compute, getRun, matchInbound, startFromRaw, tick } from "../lib/live/live.ts";
import { cleanReply } from "../lib/live/inbox.ts";
import type { InboundMessage } from "../lib/live/inbox.ts";
import type { SimulationResult } from "../lib/types.ts";

delete process.env.GMAIL_USER;
delete process.env.GMAIL_APP_PASSWORD;
delete process.env.KV_REST_API_URL;
delete process.env.VERCEL;
process.env.DISABLE_AI = "1";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? "✓" : "✗"} ${name}${ok || info === undefined ? "" : `  -> ${JSON.stringify(info)}`}`);
};

const T0 = Date.UTC(2026, 11, 1, 10, 0, 0);
const at = (min: number) => T0 + min * 60_000;
const guests = [
  { guest_id: "G1", name: "Neha", email: "neha@example.com", vip: "Yes" },
  { guest_id: "G2", name: "Arjun", email: "arjun@example.com", vip: "No" },
  { guest_id: "G3", name: "Priya", email: "priya@example.com", vip: "No" },
  { guest_id: "G4", name: "Vikram", email: "vikram@example.com", vip: "Yes" },
];
const event = { event_id: "EV-L1", event_name: "Live Test Dinner", venue_capacity: 3, host_email: "host@example.com", reminder_gap_minutes: 2, rsvp_window_minutes: 6 };

console.log("\n▶ Live run end to end");
const started = await startFromRaw(rawFromJson({ guests, event }), T0);
if (!started.ok || !("run" in started)) throw new Error("start failed: " + JSON.stringify(started));
const id = started.run.id;
check("4 invites at start (dry run)", started.run.sent.filter((s) => s.type === "invite").length === 4 && started.run.sent.every((s) => s.dry_run));
check("invite subjects start with [EV-L1]", started.run.sent.every((s) => s.subject.startsWith("[EV-L1] ")));

// Fake inbox: messages become visible at their minute.
type Pending = { min: number; m: InboundMessage; done?: boolean };
const inbox: Pending[] = [];
let uid = 1;
const mail = (min: number, from: string, text: string, to = "system@example.com", subject = "Re: [EV-L1] You're invited") =>
  inbox.push({ min, m: { uid: uid++, message_id: `<m${uid}@x>`, from, recipients: [to], subject, text, received_at: new Date(at(min)) } });
const fakeReader = (now: number) => async (_since: Date, h: (m: InboundMessage) => Promise<boolean>) => {
  let checked = 0;
  let accepted = 0;
  for (const p of inbox) {
    if (p.done || at(p.min) > now) continue;
    checked++;
    if (await h(p.m)) {
      p.done = true;
      accepted++;
    }
  }
  return { checked, accepted };
};

const run0 = (await getRun(id))!;
const tagTo = (gid: string) => `system+bb-${run0.tag}-${gid.toLowerCase()}@example.com`;
// G2 replies from a different address (Gmail alias case) but to the tagged reply-to address.
mail(1, "someone.else@example.com", "Yes, coming with my wife. She's vegetarian.\n\nOn Mon, 1 Dec 2026 at 10:00, Basil & Brass <system@example.com> wrote:\n> Please reply", tagTo("G2"));
mail(1.5, "priya@example.com", "maybe, let me check");
mail(3, "neha@example.com", "Yes, I'll be there");
mail(5, "priya@example.com", "still not sure, sorry");
mail(5.5, "stranger@example.com", "unrelated email");

for (const min of [1.2, 1.7, 2.1, 3.1, 4.1, 5.2, 6.1]) await tick(fakeReader(at(min)), at(min));

const run = (await getRun(id))!;
const types = (t: string) => run.sent.filter((s) => s.type === t);
check("run closed after the window", run.status === "closed", run.status);
check("G2 matched by tagged reply-to (different sender)", run.replies.some((r) => r.guest_id === "G2"));
check("quoted history stripped from reply", !run.replies.find((r) => r.guest_id === "G2")!.text.includes("wrote:"));
check("exactly one clarification, to G3", types("clarification").length === 1 && types("clarification")[0].guest_id === "G3");
check("reminders only to non-repliers, max 2 each", types("reminder").every((s) => ["G1", "G4"].includes(s.guest_id!)) && types("reminder").filter((s) => s.guest_id === "G4").length === 2);
check("G1 got 1 reminder (replied at minute 3)", types("reminder").filter((s) => s.guest_id === "G1").length === 1);
check("escalation for silent VIP G4", types("escalation").length === 1 && types("escalation")[0].subject === "[EV-L1] ESCALATION [G4]");
check("one Final headcount email", types("final_headcount").length === 1 && types("final_headcount")[0].subject === "[EV-L1] Final headcount");
check("unrelated email ignored", !inbox.find((p) => p.m.from === "stranger@example.com")!.done);
const keys = run.sent.map((s) => s.key);
check("no email sent twice", new Set(keys).size === keys.length);
check("every subject starts with [EV-L1]", run.sent.every((s) => s.subject.startsWith("[EV-L1] ")));
check("nothing to the caterer: only guests + host", run.sent.every((s) => s.to === "host@example.com" || guests.some((g) => g.email === s.to)));

// Same replies through the graded instant mode must give the identical Final headcount.
const instant = (await runJson({
  guests,
  event,
  replies: run.replies.map((r) => ({ guest_id: r.guest_id, minutes_after_start: r.minute, reply: r.text })),
})) as SimulationResult;
const liveFinal = types("final_headcount")[0].body;
check("Final headcount identical to instant mode", liveFinal === instant.final_headcount.body, { liveFinal, instant: instant.final_headcount.body });
console.log(liveFinal.split("\n").map((l) => "      " + l).join("\n"));

// Late reply is recorded but not used.
mail(7, "vikram@example.com", "Yes coming!");
await tick(fakeReader(at(7)), at(7)); // run is no longer active: reply should not be processed by an active run
const afterLate = (await getRun(id))!;
check("no emails after close", afterLate.sent.length === run.sent.length);

console.log("\n▶ Close early + manual reply");
const s2 = await startFromRaw(rawFromJson({ guests, event: { ...event, event_id: "EV-L2", rsvp_window_minutes: 30, reminder_gap_minutes: 10 } }), T0);
if (!s2.ok || !("run" in s2)) throw new Error("start 2 failed");
const r2 = s2.run;
const { addReply } = await import("../lib/live/live.ts");
await addReply(r2, "G2", "Yes, me plus 1", new Date(at(1)), "manual");
await advance(r2, at(1));
await closeNow(r2, at(2));
check("closed early at minute 2", r2.status === "closed" && r2.closed_minute === 2, r2.closed_minute);
check("no reminders when closed before the first gap", r2.sent.filter((s) => s.type === "reminder").length === 0);
check("final headcount has G2 attending 2", /G2 \| ATTENDING \| 2/.test(r2.sent.find((s) => s.type === "final_headcount")?.body ?? ""));
check("compute() still works on a closed run", compute(r2).final_headcount.total_headcount === 2);

console.log("\n▶ Host actions after close (cancel / promote)");
{
  const { hostAdjust } = await import("../lib/live/live.ts");
  const s3 = await startFromRaw(rawFromJson({ guests, event: { ...event, event_id: "EV-L3", venue_capacity: 3 } }), T0);
  if (!s3.ok || !("run" in s3)) throw new Error("start 3 failed");
  const r3 = s3.run;
  await addReply(r3, "G2", "Yes, coming with my wife", new Date(at(1)), "manual"); // non-VIP first, party of 2
  await addReply(r3, "G1", "Yes, bringing my husband", new Date(at(2)), "manual"); // VIP, party of 2
  await closeNow(r3, at(3));
  check("before: VIP G1 seated, G2 waitlisted", /G1 \| ATTENDING \| 2/.test(compute(r3).final_headcount.body) && /G2 \| WAITLISTED \| 0/.test(compute(r3).final_headcount.body));
  const tooBig = await hostAdjust(r3, "promote", "G2");
  check("promote refused when the party does not fit", !tooBig.ok);
  check("cancel needs a seated guest", !(await hostAdjust(r3, "cancel", "G3")).ok);
  check("cancel G1 works", (await hostAdjust(r3, "cancel", "G1")).ok && /G1 \| DECLINED \| 0/.test(compute(r3).final_headcount.body));
  check("promote G2 now fits", (await hostAdjust(r3, "promote", "G2")).ok && /G2 \| ATTENDING \| 2/.test(compute(r3).final_headcount.body));
  const ups = r3.sent.filter((x) => x.type === "headcount_update");
  check("updated headcount emailed to host each time", ups.length === 2 && ups.every((u) => u.subject === "[EV-L3] Final headcount (updated)" && u.to === "host@example.com"));
  check("updated email keeps the exact format", ups[1].body.includes("G2 | ATTENDING | 2\n") && ups[1].body.includes("Total headcount (including plus-ones): 2"));
  check("promoted guest told", r3.sent.some((x) => x.type === "promotion" && x.guest_id === "G2" && x.subject.startsWith("[EV-L3] ")));
  check("original Final headcount email unchanged", r3.sent.filter((x) => x.type === "final_headcount").length === 1);
  check("not allowed while open", !(await hostAdjust({ ...r3, status: "open" }, "cancel", "G2")).ok);
}

console.log("\n▶ Late close: no reminders after RSVPs close");
{
  const s4 = await startFromRaw(rawFromJson({ guests, event: { ...event, event_id: "EV-L4" } }), T0);
  if (!s4.ok || !("run" in s4)) throw new Error("start 4 failed");
  const r4 = s4.run;
  await addReply(r4, "G2", "maybe", new Date(at(1)), "manual"); // clarification due at minute 1, but no tick ran
  await advance(r4, at(30)); // first check long after the 6-minute window
  check("late close sends no reminders", r4.sent.filter((x) => x.type === "reminder").length === 0);
  check("late close sends no clarification", r4.sent.filter((x) => x.type === "clarification").length === 0);
  check("late close still sends escalations + Final headcount and closes", r4.status === "closed" && r4.sent.some((x) => x.type === "final_headcount") && r4.sent.filter((x) => x.type === "escalation").length === 2);
}

console.log("\n▶ Invalid roster in live mode");
const bad = await startFromRaw(rawFromJson({ guests: [], event }), T0);
check("invalid roster rejected, nothing sent", !bad.ok && "guests_emailed" in bad && bad.guests_emailed === 0);
check("host notification prepared", !bad.ok && "host_notification" in bad && !!bad.host_notification?.subject.startsWith("[EV-L1] "));

console.log("\n▶ Reply matching + cleaning");
const fakeRun = { ...run0, tag: "abc123" };
check("tag match", matchInbound({ uid: 1, message_id: "x", from: "x@y.com", recipients: ["sys+bb-abc123-g3@gmail.com"], subject: "", text: "", received_at: new Date() }, [fakeRun])?.guestId === "G3");
check("sender match", matchInbound({ uid: 1, message_id: "x", from: "arjun@example.com", recipients: ["sys@gmail.com"], subject: "", text: "", received_at: new Date() }, [fakeRun])?.guestId === "G2");
{
  process.env.GMAIL_USER = "arjun@example.com";
  process.env.GMAIL_APP_PASSWORD = "x";
  check("own outgoing email is not a reply (sender = app mailbox)", matchInbound({ uid: 1, message_id: "x", from: "arjun@example.com", recipients: ["sys@gmail.com"], subject: "[EV-L1] Reminder", text: "", received_at: new Date() }, [fakeRun]) === null);
  check("a tagged reply from the app mailbox still matches", matchInbound({ uid: 1, message_id: "x", from: "arjun@example.com", recipients: ["arjun+bb-abc123-g3@example.com"], subject: "", text: "", received_at: new Date() }, [fakeRun])?.guestId === "G3");
  delete process.env.GMAIL_USER;
  delete process.env.GMAIL_APP_PASSWORD;
}
check("no match", matchInbound({ uid: 1, message_id: "x", from: "nobody@x.com", recipients: ["sys@gmail.com"], subject: "", text: "", received_at: new Date() }, [fakeRun]) === null);
check("cleanReply drops signature", cleanReply("Yes coming\n\nSent from my iPhone") === "Yes coming");
check("cleanReply drops > quotes", cleanReply("No thanks\n> original") === "No thanks");
check("cleanReply handles wrapped 'wrote:'", cleanReply("Count me in\n\nOn Mon, Dec 1, 2026 at 10:00 AM Basil & Brass\n<sys@gmail.com> wrote:\n> hi") === "Count me in");

console.log("\n▶ Resend sending (mocked API, fake key)");
{
  const { sendMail, provider, replyAddress } = await import("../lib/live/mailer.ts");
  const realFetch = globalThis.fetch;
  const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  let status = 200;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(status === 200 ? { id: "x" } : { name: "validation_error", message: "You can only send testing emails to your own email address" }), { status });
  }) as typeof fetch;
  process.env.RESEND_API_KEY = "test-key-not-real";
  process.env.RESEND_FROM = "rsvp@example.com";
  try {
    check("provider is resend when RESEND_API_KEY is set", provider() === "resend");
    const ok = await sendMail({ to: "guest@example.com", subject: "[EV-1] Hi", text: "Body", replyTo: "r@example.com" });
    const c = calls[0];
    check("posts to the Resend emails API", c?.url === "https://api.resend.com/emails");
    check("bearer auth header", c?.headers.Authorization === "Bearer test-key-not-real");
    check("from / to / subject / text / reply_to", c?.body.from === "Basil & Brass Events <rsvp@example.com>" && JSON.stringify(c.body.to) === '["guest@example.com"]' && c.body.subject === "[EV-1] Hi" && c.body.text === "Body" && c.body.reply_to === "r@example.com");
    check("success is not a dry run", ok.ok && !ok.dry_run);
    status = 403;
    const bad = await sendMail({ to: "guest@example.com", subject: "s", text: "t" });
    check("403 explains the verified-domain limit", !bad.ok && /verified domain/i.test(bad.error ?? ""), bad.error);
    check("no Gmail inbox: no tagged reply-to", replyAddress("abc", "G1") === undefined);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM;
  }
}

console.log("\n▶ Gmail-label storage (fake IMAP server)");
{
  const { gmailBackend, DATA_LABEL } = await import("../lib/live/gmail-store.ts");
  type Msg = { uid: number; raw: string; box: string };
  class FakeImap {
    usable = true;
    msgs: Msg[] = [];
    next = 1;
    mailbox = { exists: 0 };
    private sync() {
      this.mailbox = { exists: this.msgs.filter((m) => m.box === DATA_LABEL).length };
    }
    async getMailboxLock() {
      return { release() {} };
    }
    async *fetch() {
      for (const m of this.msgs.filter((x) => x.box === DATA_LABEL)) yield { uid: m.uid, envelope: { subject: /^Subject: (.*)$/m.exec(m.raw)![1] } };
    }
    async fetchOne(uid: string) {
      const m = this.msgs.find((x) => x.uid === Number(uid) && x.box === DATA_LABEL);
      return m ? { source: Buffer.from(m.raw) } : false;
    }
    async append(box: string, raw: string) {
      this.msgs.push({ uid: this.next++, raw, box });
      this.sync();
    }
    async messageMove(range: string, dest: string) {
      for (const u of range.split(",")) {
        const m = this.msgs.find((x) => x.uid === Number(u));
        if (m) m.box = dest;
      }
      this.sync();
    }
    async logout() {}
  }
  const fake = new FakeImap();
  const G = globalThis as unknown as { __bbGmailStore?: unknown; __bbBackend?: unknown };
  G.__bbGmailStore = { client: fake, chain: Promise.resolve() };
  const b = gmailBackend();
  await b.set("a", { hello: "world", n: 1 });
  check("set + get round trip", JSON.stringify(await b.get("a")) === '{"hello":"world","n":1}');
  await b.set("a", { n: 2 });
  check("overwrite keeps one live copy, old one moved to Trash", fake.mailbox.exists === 1 && fake.msgs.filter((m) => m.box === "[Gmail]/Trash").length === 1);
  check("get returns newest", JSON.stringify(await b.get("a")) === '{"n":2}');
  check("missing key is null", (await b.get("nope")) === null);
  check("lock taken once", (await b.setNx("lock", "x", 60)) === true && (await b.setNx("lock", "y", 60)) === false);
  await b.del("lock");
  check("lock free after delete", (await b.setNx("lock", "z", 60)) === true);
  check("expired lock can be retaken", (await b.setNx("short", "1", -1)) === true && (await b.setNx("short", "2", 60)) === true);
  const big = { text: "é ✓ ".repeat(5000) };
  await b.set("big", big);
  check("large unicode value survives base64 lines", JSON.stringify(await b.get("big")) === JSON.stringify(big));

  // A whole live run stored in the Gmail label.
  G.__bbBackend = b;
  const s = await startFromRaw(rawFromJson({ guests, event: { ...event, event_id: "EV-G1" } }), T0);
  if (!s.ok || !("run" in s)) throw new Error("gmail start failed");
  const stored = await getRun(s.run.id);
  check("live run saved to and read back from the Gmail label", stored?.id === s.run.id && stored.sent.length === 4);
  for (const min of [2.1, 4.1, 6.1]) await tick(null, at(min));
  const closed = await getRun(s.run.id);
  check("run closes with the Gmail store", closed?.status === "closed" && closed.sent.some((x) => x.type === "final_headcount"));
  G.__bbBackend = undefined;
}

console.log(`\n${fail ? "❌" : "✅"} ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
