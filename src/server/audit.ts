import "server-only";
import { auditLogs } from "@/db/schema";
import type { Tx } from "@/db";

/** Writes an audit entry inside the caller's RLS transaction (actor = current user). */
export async function audit(
  tx: Tx,
  actorId: string,
  action: string,
  target?: { type: string; id: string },
  metadata: Record<string, unknown> = {},
) {
  await tx.insert(auditLogs).values({
    actorId,
    action,
    targetType: target?.type,
    targetId: target?.id,
    metadata,
  });
}
