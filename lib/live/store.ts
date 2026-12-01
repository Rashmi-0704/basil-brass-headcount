// Persistence for live runs: Upstash Redis when configured, otherwise process memory (local dev only).
import { Redis } from "@upstash/redis";
import { redisConfig } from "./config.ts";
import type { LiveRun } from "./types.ts";

interface Backend {
  kind: "redis" | "memory";
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  /** Set only if absent, with an expiry. Returns true when the lock was taken. */
  setNx(key: string, value: string, seconds: number): Promise<boolean>;
}

const g = globalThis as unknown as { __bbMem?: Map<string, { v: unknown; exp: number }>; __bbBackend?: Backend };

function memoryBackend(): Backend {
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

export function backend(): Backend {
  if (g.__bbBackend) return g.__bbBackend;
  const rc = redisConfig();
  g.__bbBackend = rc ? redisBackend(rc.url, rc.token) : memoryBackend();
  return g.__bbBackend;
}

const K = {
  run: (id: string) => `bb:live:run:${id}`,
  active: "bb:live:active",
  recent: "bb:live:recent",
  lock: "bb:live:tick-lock",
  lastTick: "bb:live:last-tick",
};

export async function saveRun(run: LiveRun): Promise<void> {
  const b = backend();
  await b.set(K.run(run.id), run);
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
  const runs = await Promise.all(ids.map(getRun));
  return runs.filter((r): r is LiveRun => !!r);
}

export async function recentRuns(): Promise<LiveRun[]> {
  const ids = (await backend().get<string[]>(K.recent)) ?? [];
  const runs = await Promise.all(ids.map(getRun));
  return runs.filter((r): r is LiveRun => !!r);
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
