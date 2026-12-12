import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { runImport } from "@/server/import/run-import";

/**
 * Periodic refresh of every enabled source with a URL. Call it from a cron
 * (e.g. every 6 hours) with `Authorization: Bearer $CRON_SECRET`.
 * Each source is imported as the admin who added it, so RLS still applies.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const sources = (await db.execute<{ id: string; created_by: string }>(sql`select id, created_by from app.sources_due_for_sync()`)).rows.map((r) => ({
    id: r.id,
    createdBy: r.created_by,
  }));
  const results = [];
  for (const s of sources) {
    if (!s.createdBy) continue;
    const r = await runImport({ sourceId: s.id, actorId: s.createdBy, trigger: "scheduled" }).catch(() => ({ status: "failed" }));
    results.push({ id: s.id, status: r.status });
  }
  return Response.json({ ran: results.length, results });
}
