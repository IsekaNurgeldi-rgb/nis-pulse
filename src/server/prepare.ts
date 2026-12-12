import "server-only";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { withUser } from "@/db";
import { assessments, materials, personalAssessments, practiceAttempts, prepTopics, subjects } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";
import type { AssessmentView } from "./schedule";

export type MaterialView = typeof materials.$inferSelect & { subject: string; scope: "class" | "personal" };

/**
 * A СОР/СОЧ by id as this student sees it: a class assessment with their own
 * change applied (moved date, hidden), or one of their own assessments.
 */
export async function getAssessment(userId: string, id: string, locale: string): Promise<AssessmentView | null> {
  return withUser(userId, async (tx) => {
    const [row] = await tx
      .select({ id: assessments.id, subjectId: assessments.subjectId, subjectName: subjects.name, kind: assessments.kind, title: assessments.title, date: assessments.date, startsAt: assessments.startsAt, quarter: assessments.quarter, room: assessments.room })
      .from(assessments)
      .innerJoin(subjects, eq(subjects.id, assessments.subjectId))
      .where(and(eq(assessments.id, id), isNull(assessments.deletedAt)));
    const personalCols = { id: personalAssessments.id, subjectId: personalAssessments.subjectId, subjectName: subjects.name, kind: personalAssessments.kind, title: personalAssessments.title, date: personalAssessments.date, startsAt: personalAssessments.startsAt, quarter: personalAssessments.quarter, room: personalAssessments.room, overridesId: personalAssessments.overridesId, hidden: personalAssessments.hidden };
    if (row) {
      const [own] = await tx.select(personalCols).from(personalAssessments).innerJoin(subjects, eq(subjects.id, personalAssessments.subjectId)).where(and(eq(personalAssessments.userId, userId), eq(personalAssessments.overridesId, id)));
      const base = own && !own.hidden ? own : row;
      const { subjectName } = base;
      return { id: row.id, subjectId: base.subjectId, subject: pickLocalized(subjectName, locale), kind: base.kind, title: base.title, date: base.date, startsAt: base.startsAt, quarter: base.quarter, room: base.room, source: own ? "personal" : "class", personalId: own?.id ?? null, classAssessmentId: row.id };
    }
    const [own] = await tx.select(personalCols).from(personalAssessments).innerJoin(subjects, eq(subjects.id, personalAssessments.subjectId)).where(and(eq(personalAssessments.id, id), eq(personalAssessments.userId, userId)));
    if (!own || own.hidden) return null;
    if (own.overridesId) return null; // reached through the class id instead
    return { id: own.id, subjectId: own.subjectId, subject: pickLocalized(own.subjectName, locale), kind: own.kind, title: own.title, date: own.date, startsAt: own.startsAt, quarter: own.quarter, room: own.room, source: "personal", personalId: own.id, classAssessmentId: null };
  });
}

/** Which prep_topics / study_plans column an assessment's id belongs to. */
export function targetOf(a: Pick<AssessmentView, "classAssessmentId" | "personalId">) {
  return a.classAssessmentId ? { assessmentId: a.classAssessmentId, personalAssessmentId: null } : { assessmentId: null, personalAssessmentId: a.personalId! };
}

export async function getMaterials(userId: string, locale: string, subjectId?: string): Promise<MaterialView[]> {
  const rows = await withUser(userId, (tx) =>
    tx
      .select({ m: materials, subjectName: subjects.name })
      .from(materials)
      .innerJoin(subjects, eq(subjects.id, materials.subjectId))
      .where(subjectId ? eq(materials.subjectId, subjectId) : undefined)
      .orderBy(asc(subjects.sortOrder), desc(materials.createdAt))
      .limit(300),
  );
  return rows.map(({ m, subjectName }) => ({ ...m, subject: pickLocalized(subjectName, locale), scope: m.classId ? "class" : "personal" }));
}

export async function getPrepState(userId: string, a: Pick<AssessmentView, "classAssessmentId" | "personalId">) {
  const target = targetOf(a);
  const topicWhere = target.assessmentId ? eq(prepTopics.assessmentId, target.assessmentId) : eq(prepTopics.personalAssessmentId, target.personalAssessmentId!);
  const attemptWhere = target.assessmentId ? eq(practiceAttempts.assessmentId, target.assessmentId) : eq(practiceAttempts.personalAssessmentId, target.personalAssessmentId!);
  return withUser(userId, async (tx) => ({
    topics: await tx.select().from(prepTopics).where(and(eq(prepTopics.userId, userId), topicWhere)).orderBy(asc(prepTopics.createdAt)),
    attempts: await tx
      .select({ id: practiceAttempts.id, mode: practiceAttempts.mode, correct: practiceAttempts.correct, gradable: practiceAttempts.gradable, finishedAt: practiceAttempts.finishedAt, createdAt: practiceAttempts.createdAt })
      .from(practiceAttempts)
      .where(and(eq(practiceAttempts.userId, userId), attemptWhere))
      .orderBy(desc(practiceAttempts.createdAt))
      .limit(20),
  }));
}

export async function getAttempt(userId: string, id: string) {
  const [row] = await withUser(userId, (tx) => tx.select().from(practiceAttempts).where(eq(practiceAttempts.id, id)));
  return row ?? null;
}

/** Topics with progress for many assessments at once (overview page). */
export async function getPrepProgress(userId: string) {
  const rows = await withUser(userId, (tx) => tx.select({ assessmentId: prepTopics.assessmentId, personalAssessmentId: prepTopics.personalAssessmentId, done: prepTopics.done }).from(prepTopics).where(eq(prepTopics.userId, userId)));
  const map = new Map<string, { total: number; done: number }>();
  for (const r of rows) {
    const key = (r.assessmentId ?? r.personalAssessmentId)!;
    const v = map.get(key) ?? { total: 0, done: 0 };
    v.total++;
    if (r.done) v.done++;
    map.set(key, v);
  }
  return map;
}
