"use server";
import { randomBytes } from "node:crypto";
import { and, count, desc, eq, gt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { feedbackAttachments, feedbackComments, feedbackReports } from "@/db/schema";
import { DAILY_LIMIT, FEEDBACK_PRIORITIES, FEEDBACK_STATUSES, feedbackSchema, HOURLY_LIMIT, makePublicId, MAX_SCREENSHOT_BYTES, sniffImage } from "@/lib/feedback";
import { audit } from "@/server/audit";
import { getSession, getViewer } from "@/server/session";

type Result = { ok: true; publicId?: string } | { ok: false; error: string };

export async function submitFeedback(input: z.input<typeof feedbackSchema>): Promise<Result> {
  const userId = (await getSession())?.user.id;
  if (!userId) return { ok: false, error: "unauthorized" };
  const p = feedbackSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const v = p.data;
  // Bots fill the hidden field: accept silently, store nothing.
  if (v.website) return { ok: true };
  let image: { mime: string; data: Buffer } | null = null;
  if (v.screenshot) {
    const data = Buffer.from(v.screenshot.data, "base64");
    const kind = sniffImage(data);
    if (!kind || kind !== v.screenshot.mime || data.length > MAX_SCREENSHOT_BYTES || data.length < 100) return { ok: false, error: "bad_image" };
    image = { mime: kind, data };
  }
  const res = await withUser(userId, async (tx) => {
    const [{ hour }] = await tx.select({ hour: count() }).from(feedbackReports).where(and(eq(feedbackReports.userId, userId), gt(feedbackReports.createdAt, new Date(Date.now() - 3600_000))));
    const [{ day }] = await tx.select({ day: count() }).from(feedbackReports).where(and(eq(feedbackReports.userId, userId), gt(feedbackReports.createdAt, new Date(Date.now() - 86400_000))));
    if (hour >= HOURLY_LIMIT || day >= DAILY_LIMIT) return { error: "too_many" };
    const [same] = await tx.select({ id: feedbackReports.id }).from(feedbackReports).where(and(eq(feedbackReports.userId, userId), eq(feedbackReports.description, v.description), gt(feedbackReports.createdAt, new Date(Date.now() - 600_000))));
    if (same) return { error: "duplicate" };
    const publicId = makePublicId(randomBytes(6));
    const [row] = await tx
      .insert(feedbackReports)
      .values({ publicId, userId, category: v.category, description: v.description, expected: v.expected || null, techInfo: v.tech, hasScreenshot: Boolean(image) })
      .returning({ id: feedbackReports.id });
    if (image) await tx.insert(feedbackAttachments).values({ reportId: row.id, userId, mime: image.mime, data: image.data });
    return { publicId };
  });
  if ("error" in res) return { ok: false, error: res.error! };
  revalidatePath("/profile");
  return { ok: true, publicId: res.publicId };
}

async function adminId() {
  const v = await getViewer();
  return v?.isPlatformAdmin ? v.user.id : null;
}

const updateSchema = z.object({ id: z.uuid(), status: z.enum(FEEDBACK_STATUSES).optional(), priority: z.enum(FEEDBACK_PRIORITIES).optional() });

export async function updateReport(input: z.input<typeof updateSchema>): Promise<Result> {
  const userId = await adminId();
  const p = updateSchema.safeParse(input);
  if (!userId) return { ok: false, error: "forbidden" };
  if (!p.success) return { ok: false, error: "invalid" };
  const { id, status, priority } = p.data;
  await withUser(userId, async (tx) => {
    await tx.update(feedbackReports).set({ ...(status ? { status, fixedAt: status === "fixed" ? new Date() : undefined } : {}), ...(priority ? { priority } : {}), updatedAt: new Date() }).where(eq(feedbackReports.id, id));
    await audit(tx, userId, "feedback.update", { type: "feedback", id }, { status, priority });
  });
  revalidatePath("/admin/feedback");
  return { ok: true };
}

export async function addComment(reportId: string, text: string): Promise<Result> {
  const userId = await adminId();
  const body = text.trim();
  if (!userId) return { ok: false, error: "forbidden" };
  if (!z.uuid().safeParse(reportId).success || body.length < 1 || body.length > 2000) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => tx.insert(feedbackComments).values({ reportId, authorId: userId, text: body }));
  revalidatePath("/admin/feedback");
  return { ok: true };
}

/** Merges a duplicate into the original: the duplicate is closed and points to it. */
export async function markDuplicate(reportId: string, originalPublicId: string): Promise<Result> {
  const userId = await adminId();
  if (!userId) return { ok: false, error: "forbidden" };
  if (!z.uuid().safeParse(reportId).success || !/^NP-[2-9A-Z]{6}$/.test(originalPublicId.trim().toUpperCase())) return { ok: false, error: "invalid" };
  const res = await withUser(userId, async (tx) => {
    const [orig] = await tx.select({ id: feedbackReports.id, duplicateOf: feedbackReports.duplicateOf }).from(feedbackReports).where(eq(feedbackReports.publicId, originalPublicId.trim().toUpperCase()));
    if (!orig || orig.id === reportId) return "not_found";
    const target = orig.duplicateOf ?? orig.id;
    await tx.update(feedbackReports).set({ duplicateOf: target, status: "closed", updatedAt: new Date() }).where(eq(feedbackReports.id, reportId));
    // Re-point anything that was merged into this report.
    await tx.update(feedbackReports).set({ duplicateOf: target }).where(eq(feedbackReports.duplicateOf, reportId));
    await audit(tx, userId, "feedback.merge", { type: "feedback", id: reportId }, { into: target });
    return null;
  });
  if (res) return { ok: false, error: res };
  revalidatePath("/admin/feedback");
  return { ok: true };
}

export async function getMyReports() {
  const userId = (await getSession())?.user.id;
  if (!userId) return [];
  return withUser(userId, (tx) =>
    tx
      .select({ id: feedbackReports.id, publicId: feedbackReports.publicId, category: feedbackReports.category, status: feedbackReports.status, createdAt: feedbackReports.createdAt, description: feedbackReports.description })
      .from(feedbackReports)
      .where(eq(feedbackReports.userId, userId))
      .orderBy(desc(feedbackReports.createdAt))
      .limit(20),
  );
}
