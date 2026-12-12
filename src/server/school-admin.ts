import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { withUser } from "@/db";
import { assessments, classes, importIssues, importRuns, lessons, scheduleSources, schools, subjects } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";
import { academicYearStart } from "@/lib/academic-year";

/** Everything the school admin page shows. Returns null when RLS gives no access. */
export async function getSchoolAdminData(userId: string, schoolId: string, locale: string, classId: string | null) {
  return withUser(userId, async (tx) => {
    const [school] = await tx.select().from(schools).where(eq(schools.id, schoolId));
    if (!school) return null;
    const sources = await tx.select().from(scheduleSources).where(eq(scheduleSources.schoolId, schoolId)).orderBy(asc(scheduleSources.createdAt));
    const [{ allowed }] = (await tx.execute<{ allowed: boolean }>(sql`select app.is_school_admin(${schoolId}::uuid) as allowed`)).rows;
    if (!allowed) return null;
    const classRows = await tx
      .select()
      .from(classes)
      .where(and(eq(classes.schoolId, schoolId), eq(classes.academicYear, academicYearStart(new Date()))))
      .orderBy(asc(classes.grade), asc(classes.letter));
    const sourceIds = sources.map((s) => s.id);
    const runs = sourceIds.length
      ? await tx.select().from(importRuns).where(inArray(importRuns.sourceId, sourceIds)).orderBy(desc(importRuns.createdAt)).limit(10)
      : [];
    const issues = await tx
      .select()
      .from(importIssues)
      .where(and(eq(importIssues.schoolId, schoolId), eq(importIssues.status, "open")))
      .orderBy(desc(importIssues.createdAt))
      .limit(50);
    const subjectRows = await tx.select({ id: subjects.id, name: subjects.name }).from(subjects).orderBy(asc(subjects.sortOrder));
    const subjectName = new Map(subjectRows.map((s) => [s.id, pickLocalized(s.name, locale)]));
    const selectedClass = classId && classRows.some((c) => c.id === classId) ? classId : (classRows[0]?.id ?? null);
    const classLessons = selectedClass
      ? await tx.select().from(lessons).where(and(eq(lessons.classId, selectedClass), isNull(lessons.deletedAt))).orderBy(asc(lessons.weekday), asc(lessons.period))
      : [];
    const classAssessments = selectedClass
      ? await tx.select().from(assessments).where(and(eq(assessments.classId, selectedClass), isNull(assessments.deletedAt))).orderBy(asc(assessments.date))
      : [];
    return {
      school: { id: school.id, name: pickLocalized(school.name, locale) },
      sources,
      runs: runs.map((r) => ({ ...r, sourceTitle: sources.find((s) => s.id === r.sourceId)?.title ?? "" })),
      issues,
      classes: classRows,
      selectedClass,
      subjects: subjectRows.map((s) => ({ id: s.id, name: pickLocalized(s.name, locale) })),
      lessons: classLessons.map((l) => ({ ...l, subject: subjectName.get(l.subjectId) ?? "" })),
      assessments: classAssessments.map((a) => ({ ...a, subject: subjectName.get(a.subjectId) ?? "" })),
    };
  });
}
