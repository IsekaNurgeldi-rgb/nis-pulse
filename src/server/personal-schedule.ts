import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { withUser } from "@/db";
import { lessons, personalLessons, userProfiles } from "@/db/schema";

type Tx = Parameters<Parameters<typeof withUser>[1]>[0];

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
export async function clearSlot(tx: Tx, userId: string, weekday: number, period: number) {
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

/** Puts the student's own lesson into a slot (replaces the class lesson there for them only). */
export async function upsertPersonalLesson(
  tx: Tx,
  userId: string,
  v: { weekday: number; period: number; subjectId: string; startsAt: string; endsAt: string; room: string | null },
) {
  const values = { subjectId: v.subjectId, startsAt: v.startsAt, endsAt: v.endsAt, room: v.room || null, hidden: false };
  await tx
    .insert(personalLessons)
    .values({ userId, weekday: v.weekday, period: v.period, ...values })
    .onConflictDoUpdate({ target: [personalLessons.userId, personalLessons.weekday, personalLessons.period], set: { ...values, updatedAt: new Date() } });
}
