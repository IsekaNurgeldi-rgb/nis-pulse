import { eq } from "drizzle-orm";
import { withUser } from "@/db";
import { feedbackAttachments } from "@/db/schema";
import { getSession } from "@/server/session";

/** Serves a report's screenshot to its author or a platform admin (RLS decides). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const [row] = await withUser(session.user.id, (tx) => tx.select({ mime: feedbackAttachments.mime, data: feedbackAttachments.data }).from(feedbackAttachments).where(eq(feedbackAttachments.reportId, id)));
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
    },
  });
}
