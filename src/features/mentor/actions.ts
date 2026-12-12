"use server";
import { and, eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { mentorCache, studyPlanItems, studyPlans, topicMastery, userSettings } from "@/db/schema";
import { localDate } from "@/lib/dates";
import { generatePlan, recordSelfRating } from "@/server/mentor";
import { getAssessment } from "@/server/prepare";
import { getViewer } from "@/server/session";

type Result = { ok: true } | { ok: false; error: string };

async function ctx() {
  const v = await getViewer();
  if (!v?.profile) return null;
  return { userId: v.user.id, grade: v.profile.classGrade ?? null, today: localDate(new Date(), v.profile.cityTimezone ?? "Asia/Almaty") };
}

const done = () => {
  revalidatePath("/prepare", "layout");
  revalidatePath("/home");
};

export async function createPlan(assessmentId: string, dailyMinutes?: number): Promise<Result> {
  const c = await ctx();
  if (!c) return { ok: false, error: "unauthorized" };
  if (!z.uuid().safeParse(assessmentId).success || (dailyMinutes !== undefined && !z.number().int().min(10).max(240).safeParse(dailyMinutes).success)) return { ok: false, error: "invalid" };
  const a = await getAssessment(c.userId, assessmentId, await getLocale());
  if (!a) return { ok: false, error: "invalid" };
  if (a.date < c.today) return { ok: false, error: "past" };
  const r = await generatePlan(c.userId, a, { today: c.today, grade: c.grade, dailyMinutes });
  done();
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

const statusSchema = z.enum(["planned", "done", "skipped", "declined"]);

export async function setItemStatus(itemId: string, status: z.infer<typeof statusSchema>): Promise<Result> {
  const c = await ctx();
  if (!c || !z.uuid().safeParse(itemId).success || !statusSchema.safeParse(status).success) return { ok: false, error: "invalid" };
  await withUser(c.userId, (tx) => tx.update(studyPlanItems).set({ status, completedAt: status === "done" ? new Date() : null, updatedAt: new Date() }).where(eq(studyPlanItems.id, itemId)));
  done();
  return { ok: true };
}

/** Moves an item to another day between today and the assessment date. */
export async function moveItem(itemId: string, day: string): Promise<Result> {
  const c = await ctx();
  if (!c || !z.uuid().safeParse(itemId).success || !z.iso.date().safeParse(day).success) return { ok: false, error: "invalid" };
  const ok = await withUser(c.userId, async (tx) => {
    const [row] = await tx.select({ target: studyPlans.targetDate }).from(studyPlanItems).innerJoin(studyPlans, eq(studyPlans.id, studyPlanItems.planId)).where(eq(studyPlanItems.id, itemId));
    if (!row || day < c.today || day > row.target) return false;
    await tx.update(studyPlanItems).set({ day, updatedAt: new Date() }).where(eq(studyPlanItems.id, itemId));
    return true;
  });
  done();
  return ok ? { ok: true } : { ok: false, error: "bad_day" };
}

/**
 * After studying (e.g. a Focus Garden session) the student rates their understanding.
 * Finishing a timer alone never marks a topic as learned: the student decides.
 */
export async function rateItem(itemId: string, understanding: number, markDone: boolean): Promise<Result> {
  const c = await ctx();
  if (!c || !z.uuid().safeParse(itemId).success || !z.number().int().min(1).max(5).safeParse(understanding).success) return { ok: false, error: "invalid" };
  await withUser(c.userId, async (tx) => {
    const [row] = await tx.select({ item: studyPlanItems, subjectId: studyPlans.subjectId }).from(studyPlanItems).innerJoin(studyPlans, eq(studyPlans.id, studyPlanItems.planId)).where(eq(studyPlanItems.id, itemId));
    if (!row) return;
    await tx.update(studyPlanItems).set({ understanding, ...(markDone ? { status: "done" as const, completedAt: new Date() } : {}), updatedAt: new Date() }).where(eq(studyPlanItems.id, itemId));
    // Combined items ("A, B, C") are rated as a whole; single topics feed the mastery model.
    if (row.item.format !== "rest" && row.item.format !== "test") await recordSelfRating(tx, c.userId, row.subjectId, row.item.topic, understanding, c.today);
  });
  done();
  revalidatePath("/focus");
  return { ok: true };
}

export async function setPersonalization(on: boolean): Promise<Result> {
  const c = await ctx();
  if (!c) return { ok: false, error: "unauthorized" };
  await withUser(c.userId, (tx) => tx.insert(userSettings).values({ userId: c.userId, mentorPersonalization: on }).onConflictDoUpdate({ target: userSettings.userId, set: { mentorPersonalization: on, updatedAt: new Date() } }));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setStudyMinutes(minutes: number): Promise<Result> {
  const c = await ctx();
  if (!c || !z.number().int().min(10).max(240).safeParse(minutes).success) return { ok: false, error: "invalid" };
  await withUser(c.userId, (tx) => tx.insert(userSettings).values({ userId: c.userId, studyMinutesPerDay: minutes }).onConflictDoUpdate({ target: userSettings.userId, set: { studyMinutesPerDay: minutes, updatedAt: new Date() } }));
  revalidatePath("/", "layout");
  return { ok: true };
}

const ratingSchema = z.object({ id: z.uuid(), selfRating: z.number().int().min(1).max(5).nullable() });

/** Lets the student correct what the mentor stored about a topic. */
export async function correctMastery(input: z.input<typeof ratingSchema>): Promise<Result> {
  const c = await ctx();
  const p = ratingSchema.safeParse(input);
  if (!c || !p.success) return { ok: false, error: "invalid" };
  await withUser(c.userId, (tx) => tx.update(topicMastery).set({ selfRating: p.data.selfRating, updatedAt: new Date() }).where(eq(topicMastery.id, p.data.id)));
  revalidatePath("/profile");
  return { ok: true };
}

export async function deleteMastery(id: string): Promise<Result> {
  const c = await ctx();
  if (!c || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  await withUser(c.userId, (tx) => tx.delete(topicMastery).where(eq(topicMastery.id, id)));
  revalidatePath("/profile");
  return { ok: true };
}

/** Deletes everything the mentor learned (progress, cached advice). Plans and tasks stay. */
export async function clearMentorMemory(): Promise<Result> {
  const c = await ctx();
  if (!c) return { ok: false, error: "unauthorized" };
  await withUser(c.userId, async (tx) => {
    await tx.delete(topicMastery).where(eq(topicMastery.userId, c.userId));
    await tx.delete(mentorCache).where(eq(mentorCache.userId, c.userId));
    await tx.update(studyPlanItems).set({ understanding: null }).where(and(eq(studyPlanItems.userId, c.userId)));
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
