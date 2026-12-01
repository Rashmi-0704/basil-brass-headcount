// Live email mode configuration, read from environment variables.
// Names are case-sensitive on Vercel, so both the conventional and lower-case spellings are accepted.

const env = (...names: string[]): string => {
  for (const n of names) {
    const v = process.env[n]?.trim();
    if (v) return v;
  }
  return "";
};

export function mailConfig(): { user: string; pass: string } | null {
  const user = env("GMAIL_USER", "gmail_user");
  // Google shows App Passwords as "abcd efgh ijkl mnop"; the spaces are not part of it.
  // GOOGLE / GOOGLE_APP_PASSWORD are accepted too: the name this project's variable was saved under.
  const pass = env("GMAIL_APP_PASSWORD", "gmail_app_password", "GOOGLE_APP_PASSWORD", "GOOGLE").replace(/\s+/g, "");
  return user && pass ? { user, pass } : null;
}

/**
 * Resend (https://resend.com) for sending. RESEND_FROM must be on a domain verified in Resend;
 * without one, Resend's test sender only delivers to the account owner's own address.
 */
export function resendConfig(): { key: string; from: string } | null {
  const key = env("RESEND_API_KEY", "resend_api_key");
  if (!key) return null;
  return { key, from: env("RESEND_FROM", "resend_from") || "onboarding@resend.dev" };
}

export function redisConfig(): { url: string; token: string } | null {
  const url = env("KV_REST_API_URL", "UPSTASH_REDIS_REST_URL", "kv_rest_api_url", "upstash_redis_rest_url");
  const token = env("KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN", "kv_rest_api_token", "upstash_redis_rest_token");
  return url && token ? { url, token } : null;
}

/** Postgres connection string: Neon (DATABASE_URL / POSTGRES_URL) or Supabase (POSTGRES_URL). */
export function postgresUrl(): string | null {
  return env("POSTGRES_URL", "DATABASE_URL", "postgres_url", "database_url") || null;
}

export type StorageKind = "redis" | "postgres" | "gmail" | "memory";

/** Which store live runs use: Redis, then Postgres, then a hidden label in the Gmail account, then memory. */
export function storageKind(): StorageKind {
  if (redisConfig()) return "redis";
  if (postgresUrl()) return "postgres";
  if (mailConfig()) return "gmail";
  return "memory";
}

/** True on Vercel, where each request may run on a different instance (memory is not shared). */
export const onServerless = (): boolean => !!process.env.VERCEL;
