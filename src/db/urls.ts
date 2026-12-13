/**
 * Connection URLs for hosted deploys. With the Vercel ↔ Neon integration the
 * platform injects DATABASE_URL (pooled) and DATABASE_URL_UNPOOLED as the
 * database owner. When NIS_APP_PASSWORD is set we derive the runtime URL for
 * the restricted nis_app role from them, so RLS always applies at runtime.
 */
const APP_ROLE = "nis_app";

export function ownerDatabaseUrl(env: Record<string, string | undefined> = process.env): string | undefined {
  if (env.DATABASE_OWNER_URL) return env.DATABASE_OWNER_URL;
  if (!env.NIS_APP_PASSWORD) return undefined;
  const url = env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL;
  return url && new URL(url).username !== APP_ROLE ? url : undefined;
}

export function runtimeDatabaseUrl(env: Record<string, string | undefined> = process.env): string | undefined {
  const url = env.DATABASE_URL;
  if (!url || !env.NIS_APP_PASSWORD) return url;
  const u = new URL(url);
  if (u.username === APP_ROLE) return url;
  u.username = APP_ROLE;
  u.password = env.NIS_APP_PASSWORD;
  return u.toString();
}
