import "server-only";
import { and, asc, desc, eq, inArray, type SQL } from "drizzle-orm";
import { withUser } from "@/db";
import { feedbackComments, feedbackReports, users } from "@/db/schema";
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES } from "@/lib/feedback";

export type ReportFilters = { status?: string; category?: string; sort?: string };

/** Platform-admin list of reports (RLS returns all of them only to platform admins). */
export async function listReports(adminId: string, f: ReportFilters) {
  const where: SQL[] = [];
  if (f.status && (FEEDBACK_STATUSES as readonly string[]).includes(f.status)) where.push(eq(feedbackReports.status, f.status as (typeof FEEDBACK_STATUSES)[number]));
  if (f.category && (FEEDBACK_CATEGORIES as readonly string[]).includes(f.category)) where.push(eq(feedbackReports.category, f.category as (typeof FEEDBACK_CATEGORIES)[number]));
  const order = f.sort === "oldest" ? [asc(feedbackReports.createdAt)] : f.sort === "category" ? [asc(feedbackReports.category), desc(feedbackReports.createdAt)] : f.sort === "priority" ? [desc(feedbackReports.priority), desc(feedbackReports.createdAt)] : [desc(feedbackReports.createdAt)];
  return withUser(adminId, async (tx) => {
    const reports = await tx
      .select({ r: feedbackReports, email: users.email })
      .from(feedbackReports)
      .leftJoin(users, eq(users.id, feedbackReports.userId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(...order)
      .limit(100);
    const ids = reports.map((x) => x.r.id);
    const comments = ids.length ? await tx.select().from(feedbackComments).where(inArray(feedbackComments.reportId, ids)).orderBy(asc(feedbackComments.createdAt)) : [];
    const byId = new Map(reports.map((x) => [x.r.id, x.r.publicId]));
    return reports.map(({ r, email }) => ({ ...r, email, duplicateOfPublicId: r.duplicateOf ? (byId.get(r.duplicateOf) ?? null) : null, comments: comments.filter((c) => c.reportId === r.id) }));
  });
}
