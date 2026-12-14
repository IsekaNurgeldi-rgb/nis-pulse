"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { assessments, personalAssessments, personalLessons } from "@/db/schema";
import { clearSlot, upsertPersonalLesson } from "@/server/personal-schedule";
import { getSession } from "@/server/session";
import { personalAssessmentSchema, personalLessonSchema, type PersonalAssessmentInput, type PersonalLessonInput } from "./schema";

export type ActionResult = { ok: true } | { ok: false; error: string };
async function uid() {
  return (await getSession())?.user.id ?? null;
}

function done(): ActionResult {
  for (const p of ["/schedule", "/home", "/diary", "/prepare", "/weekly"]) revalidatePath(p);
  return { ok: true };
}

export async function savePersonalLesson(input: PersonalLessonInput): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = personalLessonSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.some((i) => i.message === "end_before_start") ? "end_before_start" : "invalid" };
  const v = parsed.data;
  await withUser(userId, async (tx) => {
    if (v.from && (v.from.weekday !== v.weekday || v.from.period !== v.period)) await clearSlot(tx, userId, v.from.weekday, v.from.period);
    await upsertPersonalLesson(tx, userId, { weekday: v.weekday, period: v.period, subjectId: v.subjectId, startsAt: v.startsAt, endsAt: v.endsAt, room: v.room || null });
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
