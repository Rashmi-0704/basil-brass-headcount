// Zero-setup storage: keeps each record as a small message in a hidden Gmail label ("Basil-Brass-Data")
// of the same account the app sends from. One message per key; writing a key appends the new version
// and moves the old one to Trash. Used only when no Redis or Postgres is configured.
import { ImapFlow } from "imapflow";
import { mailConfig } from "./config.ts";
import type { Backend } from "./store.ts";

export const DATA_LABEL = "Basil-Brass-Data";
const PREFIX = "bbkv:";

interface Wrapped {
  v: unknown;
  exp: number; // epoch ms, 0 = never
}

const g = globalThis as unknown as { __bbGmailStore?: { client: ImapFlow | null; chain: Promise<unknown> } };

async function connect(): Promise<ImapFlow> {
  const cfg = mailConfig();
  if (!cfg) throw new Error("Gmail is not configured");
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: cfg.user, pass: cfg.pass },
    logger: false,
    socketTimeout: 30_000,
  });
  client.on("error", () => {
    /* a dropped idle connection is replaced on the next call */
  });
  await client.connect();
  try {
    await client.mailboxCreate(DATA_LABEL);
  } catch {
    /* already exists */
  }
  return client;
}

/** Run one storage operation on the data label. Operations are serialised on a shared connection. */
function withBox<T>(fn: (c: ImapFlow) => Promise<T>): Promise<T> {
  const st = (g.__bbGmailStore ??= { client: null, chain: Promise.resolve() });
  const attempt = async (fresh: boolean): Promise<T> => {
    if (fresh || !st.client || !st.client.usable) {
      try {
        await st.client?.logout();
      } catch {
        /* ignore */
      }
      st.client = await connect();
    }
    const lock = await st.client.getMailboxLock(DATA_LABEL);
    try {
      return await fn(st.client);
    } finally {
      lock.release();
    }
  };
  const run = st.chain.then(
    () => attempt(false).catch(() => attempt(true)),
    () => attempt(false).catch(() => attempt(true)),
  );
  st.chain = run.catch(() => undefined);
  return run;
}

/** subject key -> uids (ascending) */
async function index(c: ImapFlow): Promise<Map<string, number[]>> {
  const map = new Map<string, number[]>();
  const box = c.mailbox;
  if (!box || typeof box === "boolean" || box.exists === 0) return map;
  for await (const m of c.fetch("1:*", { uid: true, envelope: true })) {
    const subj = m.envelope?.subject ?? "";
    if (!subj.startsWith(PREFIX)) continue;
    const k = subj.slice(PREFIX.length);
    const list = map.get(k) ?? [];
    list.push(m.uid);
    map.set(k, list);
  }
  for (const l of map.values()) l.sort((a, b) => a - b);
  return map;
}

async function readWrapped(c: ImapFlow, uid: number): Promise<Wrapped | null> {
  const m = await c.fetchOne(String(uid), { source: true }, { uid: true });
  if (!m || !m.source) return null;
  const raw = m.source.toString("utf8");
  const sep = raw.indexOf("\r\n\r\n");
  const body = (sep >= 0 ? raw.slice(sep + 4) : raw).replace(/\s+/g, "");
  try {
    return JSON.parse(Buffer.from(body, "base64").toString("utf8")) as Wrapped;
  } catch {
    return null;
  }
}

async function trash(c: ImapFlow, uids: number[]) {
  if (!uids.length) return;
  const range = uids.join(",");
  try {
    await c.messageMove(range, "[Gmail]/Trash", { uid: true });
  } catch {
    await c.messageDelete(range, { uid: true });
  }
}

async function writeWrapped(c: ImapFlow, key: string, w: Wrapped, old: number[]) {
  const user = mailConfig()?.user ?? "app@localhost";
  const b64 = Buffer.from(JSON.stringify(w), "utf8").toString("base64").replace(/.{76}/g, "$&\r\n");
  const raw = [
    `From: Basil & Brass RSVP <${user}>`,
    `To: ${user}`,
    `Subject: ${PREFIX}${key}`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    "Content-Type: application/json; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64,
    "",
  ].join("\r\n");
  await c.append(DATA_LABEL, raw, ["\\Seen"]);
  await trash(c, old);
}

async function getWrapped(c: ImapFlow, key: string): Promise<{ w: Wrapped | null; uids: number[] }> {
  const uids = (await index(c)).get(key) ?? [];
  if (!uids.length) return { w: null, uids };
  const w = await readWrapped(c, uids[uids.length - 1]);
  return { w, uids };
}

export function gmailBackend(): Backend {
  return {
    kind: "gmail",
    get: <T,>(key: string) =>
      withBox(async (c) => {
        const { w } = await getWrapped(c, key);
        if (!w || (w.exp && w.exp < Date.now())) return null;
        return w.v as T;
      }),
    set: (key, value) =>
      withBox(async (c) => {
        const uids = (await index(c)).get(key) ?? [];
        await writeWrapped(c, key, { v: value, exp: 0 }, uids);
      }),
    del: (key) =>
      withBox(async (c) => {
        await trash(c, (await index(c)).get(key) ?? []);
      }),
    setNx: (key, value, seconds) =>
      withBox(async (c) => {
        const { w, uids } = await getWrapped(c, key);
        if (w && (!w.exp || w.exp > Date.now())) return false;
        await writeWrapped(c, key, { v: value, exp: Date.now() + seconds * 1000 }, uids);
        return true;
      }),
  };
}
