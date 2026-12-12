import "server-only";
import { and, asc, desc, eq, gte, isNull, lte } from "drizzle-orm";
import { withUser } from "@/db";
import { assessments, lessons, scheduleSources, subjects } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";

export type LessonView = {
  id: string;
  subjectId: string;
  subject: string;
  weekday: number;
  period: number;
  startsAt: string;
  endsAt: string;
  room: string | null;
};

export type AssessmentView = {
  id: string;
  subjectId: string;
  subject: string;
  kind: "sor" | "soch";
  title: string | null;
  date: string;
  startsAt: string | null;
  quarter: number | null;
  room: string | null;
};

/** Published schedule of the viewer's own class (RLS limits it to that class). */
export async function getClassSchedule(userId: string, classId: string, locale: string, range: { from: string; to: string }) {
  return withUser(userId, async (tx) => {
    const lessonRows = await tx
      .select({
        id: lessons.id,
        subjectId: lessons.subjectId,
        subjectName: subjects.name,
        weekday: lessons.weekday,
        period: lessons.period,
        startsAt: lessons.startsAt,
        endsAt: lessons.endsAt,
        room: lessons.room,
      })
      .from(lessons)
      .innerJoin(subjects, eq(subjects.id, lessons.subjectId))
      .where(and(eq(lessons.classId, classId), isNull(lessons.deletedAt), eq(lessons.status, "published")))
      .orderBy(asc(lessons.weekday), asc(lessons.period));
    const assessmentRows = await tx
      .select({
        id: assessments.id,
        subjectId: assessments.subjectId,
        subjectName: subjects.name,
        kind: assessments.kind,
        title: assessments.title,
        date: assessments.date,
        startsAt: assessments.startsAt,
        quarter: assessments.quarter,
        room: assessments.room,
      })
      .from(assessments)
      .innerJoin(subjects, eq(subjects.id, assessments.subjectId))
      .where(
        and(
          eq(assessments.classId, classId),
          isNull(assessments.deletedAt),
          eq(assessments.status, "published"),
          gte(assessments.date, range.from),
          lte(assessments.date, range.to),
        ),
      )
      .orderBy(asc(assessments.date), asc(assessments.startsAt));
    const [lastSync] = await tx
      .select({ at: scheduleSources.lastSyncedAt })
      .from(scheduleSources)
      .where(eq(scheduleSources.enabled, true))
      .orderBy(desc(scheduleSources.lastSyncedAt))
      .limit(1);
    return {
      lessons: lessonRows.map(({ subjectName, ...l }) => ({ ...l, subject: pickLocalized(subjectName, locale) })) as LessonView[],
      assessments: assessmentRows.map(({ subjectName, ...a }) => ({ ...a, subject: pickLocalized(subjectName, locale) })) as AssessmentView[],
      lastSyncedAt: lastSync?.at ?? null,
    };
  });
}

/** Subjects list for pickers, in the given language. */
export async function getSubjects(userId: string, locale: string) {
  const rows = await withUser(userId, (tx) =>
    tx.select({ id: subjects.id, name: subjects.name }).from(subjects).orderBy(asc(subjects.sortOrder)),
  );
  return rows.map((s) => ({ id: s.id, name: pickLocalized(s.name, locale) }));
}
