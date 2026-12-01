// Persistence for live runs. In order of preference:
//   1. Upstash Redis       (KV_REST_API_URL / KV_REST_API_TOKEN)
//   2. Postgres            (POSTGRES_URL / DATABASE_URL: Neon or Supabase)
//   3. The Gmail account   (a hidden "Basil-Brass-Data" label; needs nothing beyond GMAIL_USER + GMAIL_APP_PASSWORD)
//   4. Process memory      (local development only)
import { Redis } from "@upstash/redis";
import { postgresUrl, redisConfig, storageKind } from "./config.ts";
import type { StorageKind } from "./config.ts";
import type { LiveRun } from "./types.ts";

export interface Backend {
  kind: StorageKind;
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  /** Set only if absent (or expired), with an expiry. Returns true when the lock was taken. */
  setNx(key: string, value: string, seconds: number): Promise<boolean>;
}

const g = globalThis as unknown as { __bbMem?: Map<string, { v: unknown; exp: number }>; __bbBackend?: Backend };

export function memoryBackend(): Backend {
  const m = (g.__bbMem ??= new Map());
  const live = (k: string) => {
    const e = m.get(k);
    if (e && e.exp && e.exp < Date.now()) m.delete(k);
    return m.get(k);
  };
  return {
    kind: "memory",
    async get<T>(k: string) {
      const e = live(k);
      return e ? (structuredClone(e.v) as T) : null;
    },
    async set(k, v) {
      m.set(k, { v: structuredClone(v), exp: 0 });
    },
    async del(k) {
      m.delete(k);
    },
    async setNx(k, v, s) {
      if (live(k)) return false;
      m.set(k, { v, exp: Date.now() + s * 1000 });
      return true;
    },
  };
}

function redisBackend(url: string, token: string): Backend {
  const r = new Redis({ url, token });
  return {
    kind: "redis",
    async get<T>(k: string) {
      return ((await r.get<T>(k)) ?? null) as T | null;
    },
    async set(k, v) {
      await r.set(k, v);
    },
    async del(k) {
      await r.del(k);
    },
    async setNx(k, v, s) {
      return (await r.set(k, v, { nx: true, ex: s })) === "OK";
    },
  };
}

function postgresBackend(url: string): Backend {
  // Loaded lazily so the other modes never need the driver.
  let ready: Promise<import("postgres").Sql> | null = null;
  const db = () =>
    (ready ??= (async () => {
      const { default: postgres } = await import("postgres");
      // prepare: false works with Supabase's transaction pooler and Neon's pooled URLs.
      const sql = postgres(url, { ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require", max: 2, idle_timeout: 20, connect_timeout: 15, prepare: false });
      await sql`create table if not exists bb_kv (k text primary key, v jsonb not null, exp timestamptz)`;
      return sql;
    })().catch((e) => {
      ready = null;
      throw e;
    }));
  return {
    kind: "postgres",
    async get<T>(k: string) {
      const sql = await db();
      const rows = await sql<{ v: T }[]>`select v from bb_kv where k = ${k} and (exp is null or exp > now())`;
      return rows[0]?.v ?? null;
    },
    async set(k, v) {
      const sql = await db();
      await sql`insert into bb_kv (k, v, exp) values (${k}, ${sql.json(v as never)}, null)
                on conflict (k) do update set v = excluded.v, exp = null`;
    },
    async del(k) {
      const sql = await db();
      await sql`delete from bb_kv where k = ${k}`;
    },
    async setNx(k, v, s) {
      const sql = await db();
      await sql`delete from bb_kv where k = ${k} and exp is not null and exp <= now()`;
      const rows = await sql`insert into bb_kv (k, v, exp) values (${k}, ${sql.json(v)}, now() + make_interval(secs => ${s}))
                             on conflict (k) do nothing returning k`;
      return rows.length > 0;
    },
  };
}

export function backend(): Backend {
  if (g.__bbBackend) return g.__bbBackend;
  const kind = storageKind();
  const rc = redisConfig();
  const pg = postgresUrl();
  g.__bbBackend =
    kind === "redis" && rc
      ? redisBackend(rc.url, rc.token)
      : kind === "postgres" && pg
        ? postgresBackend(pg)
        : kind === "gmail"
          ? gmailBackendLazy()
          : memoryBackend();
  return g.__bbBackend;
}

/** The Gmail store lives in its own module (IMAP); loaded only when used. */
function gmailBackendLazy(): Backend {
  let real: Promise<Backend> | null = null;
  const b = () => (real ??= import("./gmail-store.ts").then((m) => m.gmailBackend()));
  return {
    kind: "gmail",
    get: async <T,>(k: string) => (await b()).get<T>(k),
    set: async (k, v) => (await b()).set(k, v),
    del: async (k) => (await b()).del(k),
    setNx: async (k, v, s) => (await b()).setNx(k, v, s),
  };
}

const K = {
  run: (id: string) => `bb:live:run:${id}`,
  active: "bb:live:active",
  recent: "bb:live:recent",
  lock: "bb:live:tick-lock",
  lastTick: "bb:live:last-tick",
  summaries: "bb:live:summaries",
};

export async function runSummaries<T>(): Promise<Record<string, T>> {
  return (await backend().get<Record<string, T>>(K.summaries)) ?? {};
}

export async function recentRunIds(): Promise<string[]> {
  return (await backend().get<string[]>(K.recent)) ?? [];
}

/**
 * Save a run. `summary` (small, for the events list) is kept in one index record so the list
 * loads with a single read instead of opening every run.
 */
export async function saveRun(run: LiveRun, summary?: Record<string, unknown>): Promise<void> {
  const b = backend();
  await b.set(K.run(run.id), run);
  if (summary) {
    const idx = (await b.get<Record<string, Record<string, unknown>>>(K.summaries)) ?? {};
    idx[run.id] = summary;
    const keep = Object.entries(idx)
      .sort(([, a], [, z]) => String(z.created_at ?? "").localeCompare(String(a.created_at ?? "")))
      .slice(0, 25);
    await b.set(K.summaries, Object.fromEntries(keep));
  }
  const active = (await b.get<string[]>(K.active)) ?? [];
  const isActive = run.status === "open";
  const nextActive = isActive ? [...new Set([...active, run.id])] : active.filter((x) => x !== run.id);
  if (nextActive.length !== active.length || isActive !== active.includes(run.id)) await b.set(K.active, nextActive);
  const recent = (await b.get<string[]>(K.recent)) ?? [];
  if (recent[0] !== run.id) await b.set(K.recent, [run.id, ...recent.filter((x) => x !== run.id)].slice(0, 25));
}

export async function getRun(id: string): Promise<LiveRun | null> {
  return backend().get<LiveRun>(K.run(id));
}

export async function activeRuns(): Promise<LiveRun[]> {
  const ids = (await backend().get<string[]>(K.active)) ?? [];
  const runs: LiveRun[] = [];
  for (const id of ids) {
    const r = await getRun(id);
    if (r) runs.push(r);
  }
  return runs;
}

export async function recentRuns(): Promise<LiveRun[]> {
  const ids = (await backend().get<string[]>(K.recent)) ?? [];
  const runs: LiveRun[] = [];
  for (const id of ids) {
    const r = await getRun(id);
    if (r) runs.push(r);
  }
  return runs;
}

export async function takeTickLock(seconds = 55): Promise<boolean> {
  return backend().setNx(K.lock, String(Date.now()), seconds);
}
export async function releaseTickLock(): Promise<void> {
  await backend().del(K.lock);
}
export async function setLastTick(info: unknown): Promise<void> {
  await backend().set(K.lastTick, info);
}
export async function getLastTick<T>(): Promise<T | null> {
  return backend().get<T>(K.lastTick);
}
