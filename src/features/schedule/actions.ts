"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { assessments, lessons, personalAssessments, personalLessons, userProfiles } from "@/db/schema";
import { getSession } from "@/server/session";
import { personalAssessmentSchema, personalLessonSchema, type PersonalAssessmentInput, type PersonalLessonInput } from "./schema";

export type ActionResult = { ok: true } | { ok: false; error: string };
type Tx = Parameters<Parameters<typeof withUser>[1]>[0];

async function uid() {
  return (await getSession())?.user.id ?? null;
}

function done(): ActionResult {
  for (const p of ["/schedule", "/home", "/diary", "/prepare", "/weekly"]) revalidatePath(p);
  return { ok: true };
}

/** The class lesson in a slot (RLS limits it to the student's own class). */
async function classLessonAt(tx: Tx, userId: string, weekday: number, period: number) {
  const [profile] = await tx.select({ classId: userProfiles.classId }).from(userProfiles).where(eq(userProfiles.userId, userId));
  if (!profile?.classId) return null;
  const [l] = await tx
    .select({ startsAt: lessons.startsAt, endsAt: lessons.endsAt })
    .from(lessons)
    .where(and(eq(lessons.classId, profile.classId), eq(lessons.weekday, weekday), eq(lessons.period, period), isNull(lessons.deletedAt), eq(lessons.status, "published")));
  return l ?? null;
}

/** Removes a slot for this student: hides the class lesson there, or drops their own row. */
async function clearSlot(tx: Tx, userId: string, weekday: number, period: number) {
  const cls = await classLessonAt(tx, userId, weekday, period);
  if (cls) {
    await tx
      .insert(personalLessons)
      .values({ userId, weekday, period, startsAt: cls.startsAt, endsAt: cls.endsAt, hidden: true, subjectId: null })
      .onConflictDoUpdate({
        target: [personalLessons.userId, personalLessons.weekday, personalLessons.period],
        set: { hidden: true, subjectId: null, room: null, updatedAt: new Date() },
      });
  } else {
    await tx.delete(personalLessons).where(and(eq(personalLessons.userId, userId), eq(personalLessons.weekday, weekday), eq(personalLessons.period, period)));
  }
}

export async function savePersonalLesson(input: PersonalLessonInput): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = personalLessonSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.some((i) => i.message === "end_before_start") ? "end_before_start" : "invalid" };
  const v = parsed.data;
  await withUser(userId, async (tx) => {
    if (v.from && (v.from.weekday !== v.weekday || v.from.period !== v.period)) await clearSlot(tx, userId, v.from.weekday, v.from.period);
    const values = { subjectId: v.subjectId, startsAt: v.startsAt, endsAt: v.endsAt, room: v.room || null, hidden: false };
    await tx
      .insert(personalLessons)
      .values({ userId, weekday: v.weekday, period: v.period, ...values })
      .onConflictDoUpdate({ target: [personalLessons.userId, personalLessons.weekday, personalLessons.period], set: { ...values, updatedAt: new Date() } });
  });
  return done();
}

export async function removeLesson(weekday: number, period: number): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const slot = z.object({ weekday: z.number().int().min(1).max(7), period: z.number().int().min(0).max(15) }).safeParse({ weekday, period });
  if (!slot.success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => clearSlot(tx, userId, weekday, period));
  return done();
}

/** Drops the student's own change in a slot, so the class lesson shows again. */
export async function resetLesson(weekday: number, period: number): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  if (![weekday, period].every(Number.isInteger)) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) =>
    tx.delete(personalLessons).where(and(eq(personalLessons.userId, userId), eq(personalLessons.weekday, weekday), eq(personalLessons.period, period))),
  );
  return done();
}

export async function savePersonalAssessment(input: PersonalAssessmentInput): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = personalAssessmentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  const values = {
    subjectId: v.subjectId,
    kind: v.kind,
    date: v.date,
    startsAt: v.startsAt ?? null,
    title: v.title || null,
    quarter: v.quarter ?? null,
    hidden: false,
    updatedAt: new Date(),
  };
  const ok = await withUser(userId, async (tx) => {
    if (v.personalId) {
      const r = await tx.update(personalAssessments).set(values).where(eq(personalAssessments.id, v.personalId)).returning({ id: personalAssessments.id });
      return r.length > 0;
    }
    if (v.overridesId) {
      const [cls] = await tx.select({ id: assessments.id }).from(assessments).where(eq(assessments.id, v.overridesId));
      if (!cls) return false;
      await tx
        .insert(personalAssessments)
        .values({ userId, overridesId: v.overridesId, ...values })
        .onConflictDoUpdate({ target: [personalAssessments.userId, personalAssessments.overridesId], set: values });
      return true;
    }
    await tx.insert(personalAssessments).values({ userId, ...values });
    return true;
  });
  return ok ? done() : { ok: false, error: "invalid" };
}

/** Deletes the student's own item, or hides a class item for them only. */
export async function removeAssessment(ref: { personalId?: string | null; classAssessmentId?: string | null }): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const ids = z.object({ personalId: z.uuid().nullish(), classAssessmentId: z.uuid().nullish() }).safeParse(ref);
  if (!ids.success) return { ok: false, error: "invalid" };
  const { personalId, classAssessmentId } = ids.data;
  const ok = await withUser(userId, async (tx) => {
    if (classAssessmentId) {
      const [a] = await tx
        .select({ subjectId: assessments.subjectId, kind: assessments.kind, date: assessments.date })
        .from(assessments)
        .where(eq(assessments.id, classAssessmentId));
      if (!a) return false;
      await tx
        .insert(personalAssessments)
        .values({ userId, overridesId: classAssessmentId, ...a, hidden: true })
        .onConflictDoUpdate({ target: [personalAssessments.userId, personalAssessments.overridesId], set: { hidden: true, updatedAt: new Date() } });
      return true;
    }
    if (personalId) {
      await tx.delete(personalAssessments).where(eq(personalAssessments.id, personalId));
      return true;
    }
    return false;
  });
  return ok ? done() : { ok: false, error: "invalid" };
}

/** Shows every hidden class СОР/СОЧ again. */
export async function restoreHiddenAssessments(): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  await withUser(userId, (tx) => tx.delete(personalAssessments).where(and(eq(personalAssessments.userId, userId), eq(personalAssessments.hidden, true))));
  return done();
}
