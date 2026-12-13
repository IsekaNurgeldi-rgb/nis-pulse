import "server-only";
import { desc, gte } from "drizzle-orm";
import { withUser } from "@/db";
import { connectSchoolSources, connectSettings, connectStats } from "@/db/schema";
import { DEFAULT_SETTINGS, type ConnectSettingsView } from "@/lib/connect/providers";

/** Deploy-time kill switch for real school data. Off unless explicitly set. */
export function realDataFlag(): boolean {
  return process.env.NIS_CONNECT_REAL_DATA === "1";
}

export async function getConnectSettings(userId: string): Promise<ConnectSettingsView> {
  const [row] = await withUser(userId, (tx) => tx.select().from(connectSettings).limit(1)).catch(() => []);
  if (!row) return { ...DEFAULT_SETTINGS };
  return { enabled: row.enabled, demoEnabled: row.demoEnabled, importEnabled: row.importEnabled, officialEnabled: row.officialEnabled, senimEnabled: row.senimEnabled, pauseNote: row.pauseNote };
}

export async function listSchoolSources(userId: string) {
  return withUser(userId, (tx) => tx.select().from(connectSchoolSources));
}

/** Anonymous counters for the admin screen (RLS: platform admins only). */
export async function getConnectStats(userId: string, days = 30) {
  const since = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
  return withUser(userId, (tx) => tx.select().from(connectStats).where(gte(connectStats.day, since)).orderBy(desc(connectStats.day)));
}
