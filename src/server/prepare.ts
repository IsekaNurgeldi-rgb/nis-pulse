import "server-only";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { withUser } from "@/db";
import { assessments, materials, practiceAttempts, prepTopics, subjects } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";
import type { AssessmentView } from "./schedule";

export type MaterialView = typeof materials.$inferSelect & { subject: string; scope: "class" | "personal" };

export async function getAssessment(userId: string, id: string, locale: string): Promise<AssessmentView | null> {
  const [row] = await withUser(userId, (tx) =>
    tx
      .select({ id: assessments.id, subjectId: assessments.subjectId, subjectName: subjects.name, kind: assessments.kind, title: assessments.title, date: assessments.date, startsAt: assessments.startsAt, quarter: assessments.quarter, room: assessments.room })
      .from(assessments)
      .innerJoin(subjects, eq(subjects.id, assessments.subjectId))
      .where(and(eq(assessments.id, id), isNull(assessments.deletedAt))),
  );
  if (!row) return null;
  const { subjectName, ...a } = row;
  return { ...a, subject: pickLocalized(subjectName, locale), source: "class", personalId: null, classAssessmentId: a.id };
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

export async function getPrepState(userId: string, assessmentId: string) {
  return withUser(userId, async (tx) => ({
    topics: await tx.select().from(prepTopics).where(and(eq(prepTopics.userId, userId), eq(prepTopics.assessmentId, assessmentId))).orderBy(asc(prepTopics.createdAt)),
    attempts: await tx
      .select({ id: practiceAttempts.id, mode: practiceAttempts.mode, correct: practiceAttempts.correct, gradable: practiceAttempts.gradable, finishedAt: practiceAttempts.finishedAt, createdAt: practiceAttempts.createdAt })
      .from(practiceAttempts)
      .where(and(eq(practiceAttempts.userId, userId), eq(practiceAttempts.assessmentId, assessmentId)))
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
  const rows = await withUser(userId, (tx) => tx.select({ assessmentId: prepTopics.assessmentId, done: prepTopics.done }).from(prepTopics).where(eq(prepTopics.userId, userId)));
  const map = new Map<string, { total: number; done: number }>();
  for (const r of rows) {
    const v = map.get(r.assessmentId) ?? { total: 0, done: 0 };
    v.total++;
    if (r.done) v.done++;
    map.set(r.assessmentId, v);
  }
  return map;
}
