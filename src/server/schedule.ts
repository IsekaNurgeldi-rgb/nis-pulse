import "server-only";
import { and, asc, desc, eq, gte, isNotNull, isNull, lte, or } from "drizzle-orm";
import { withUser } from "@/db";
import { assessments, lessons, personalAssessments, personalLessons, scheduleSources, subjects } from "@/db/schema";
import { mergeAssessments, mergeLessons } from "@/lib/schedule/merge";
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
  /** "personal" when the student added or changed this slot themselves. */
  source: "class" | "personal";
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
  source: "class" | "personal";
  /** The student's own row (set for personal items and personal overrides of class items). */
  personalId: string | null;
  /** The class assessment this item is or replaces; prepare pages hang off it. */
  classAssessmentId: string | null;
};

/**
 * The viewer's schedule: their class's published lessons and СОР/СОЧ (RLS
 * limits it to that class) with their own personal changes applied on top.
 */
export async function getClassSchedule(userId: string, classId: string | null, locale: string, range: { from: string; to: string }) {
  return withUser(userId, async (tx) => {
    const lessonCols = {
      id: lessons.id,
      subjectId: lessons.subjectId,
      subjectName: subjects.name,
      weekday: lessons.weekday,
      period: lessons.period,
      startsAt: lessons.startsAt,
      endsAt: lessons.endsAt,
      room: lessons.room,
    };
    const assessmentCols = {
      id: assessments.id,
      subjectId: assessments.subjectId,
      subjectName: subjects.name,
      kind: assessments.kind,
      title: assessments.title,
      date: assessments.date,
      startsAt: assessments.startsAt,
      quarter: assessments.quarter,
      room: assessments.room,
    };
    // One connection per transaction: queries run one after another anyway.
    const lessonRows = await (classId
        ? tx
            .select(lessonCols)
            .from(lessons)
            .innerJoin(subjects, eq(subjects.id, lessons.subjectId))
            .where(and(eq(lessons.classId, classId), isNull(lessons.deletedAt), eq(lessons.status, "published")))
            .orderBy(asc(lessons.weekday), asc(lessons.period))
        : []);
    const assessmentRows = await (classId
        ? tx
            .select(assessmentCols)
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
            .orderBy(asc(assessments.date), asc(assessments.startsAt))
        : []);
    const ownLessons = await tx
        .select({
          id: personalLessons.id,
          subjectId: personalLessons.subjectId,
          subjectName: subjects.name,
          weekday: personalLessons.weekday,
          period: personalLessons.period,
          startsAt: personalLessons.startsAt,
          endsAt: personalLessons.endsAt,
          room: personalLessons.room,
          hidden: personalLessons.hidden,
        })
        .from(personalLessons)
        .leftJoin(subjects, eq(subjects.id, personalLessons.subjectId))
        .where(eq(personalLessons.userId, userId));
    const ownAssessments = await tx
        .select({
          id: personalAssessments.id,
          subjectId: personalAssessments.subjectId,
          subjectName: subjects.name,
          kind: personalAssessments.kind,
          title: personalAssessments.title,
          date: personalAssessments.date,
          startsAt: personalAssessments.startsAt,
          quarter: personalAssessments.quarter,
          room: personalAssessments.room,
          overridesId: personalAssessments.overridesId,
          hidden: personalAssessments.hidden,
        })
        .from(personalAssessments)
        .innerJoin(subjects, eq(subjects.id, personalAssessments.subjectId))
        .where(
          and(
            eq(personalAssessments.userId, userId),
            or(and(gte(personalAssessments.date, range.from), lte(personalAssessments.date, range.to)), isNotNull(personalAssessments.overridesId)),
          ),
        );
    const [lastSync] = await tx
      .select({ at: scheduleSources.lastSyncedAt })
      .from(scheduleSources)
      .where(eq(scheduleSources.enabled, true))
      .orderBy(desc(scheduleSources.lastSyncedAt))
      .limit(1);
    const name = (n: Parameters<typeof pickLocalized>[0] | null) => (n ? pickLocalized(n, locale) : "");
    const classLessons: LessonView[] = lessonRows.map(({ subjectName, ...l }) => ({ ...l, subject: name(subjectName), source: "class" }));
    const lessonsMerged = mergeLessons(
      classLessons,
      ownLessons.map(({ subjectName, hidden, subjectId, ...l }) => ({
        weekday: l.weekday,
        period: l.period,
        hidden,
        lesson: subjectId ? { ...l, subjectId, subject: name(subjectName), source: "personal" as const } : null,
      })),
    );
    const classAssessments: AssessmentView[] = assessmentRows.map(({ subjectName, ...a }) => ({
      ...a,
      subject: name(subjectName),
      source: "class",
      personalId: null,
      classAssessmentId: a.id,
    }));
    const assessmentsMerged = mergeAssessments(
      classAssessments,
      ownAssessments.map(({ subjectName, overridesId, hidden, ...a }) => ({
        overridesId,
        // An override moved outside the range still hides the class item.
        hidden: hidden || a.date < range.from || a.date > range.to,
        item: { ...a, subject: name(subjectName), source: "personal" as const, personalId: a.id, classAssessmentId: overridesId },
      })),
    );
    return {
      lessons: lessonsMerged,
      assessments: assessmentsMerged,
      /** Class lessons as published, so the editor can offer "back to class version". */
      classLessons,
      hiddenAssessments: ownAssessments.filter((a) => a.hidden).length,
      hiddenSlots: ownLessons.filter((l) => l.hidden).map((l) => ({ id: l.id, weekday: l.weekday, period: l.period })),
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

/** Every СОР/СОЧ has a preparation page; class ones keep the class id so topics survive a moved date. */
export function prepareHref(a: Pick<AssessmentView, "classAssessmentId" | "personalId">) {
  return `/prepare/${a.classAssessmentId ?? a.personalId}`;
}

/** Stable id of an assessment for this student (prep topics, plans, progress). */
export const assessmentKey = (a: Pick<AssessmentView, "classAssessmentId" | "personalId">) => (a.classAssessmentId ?? a.personalId)!;
