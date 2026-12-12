import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { withUser } from "@/db";
import { gradeEntries, gradeTargets, subjects } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";
import { quarterResult, yearMark, type Mark, type QuarterResult } from "@/lib/grades/nis";

export type GradeEntryView = { id: string; kind: "sor" | "soch"; score: number; maxScore: number; title: string | null; date: string | null; quarter: number };
export type SubjectGrades = {
  subjectId: string;
  name: string;
  target: Mark | null;
  quarters: Record<1 | 2 | 3 | 4, { entries: GradeEntryView[]; result: QuarterResult | null }>;
  year: Mark | null;
};

/** Quarter by calendar month; the student can switch quarters on the page. */
export function currentQuarter(day: string): 1 | 2 | 3 | 4 {
  const m = Number(day.slice(5, 7));
  if (m >= 9 && m <= 10) return 1;
  if (m >= 11) return 2;
  if (m <= 3) return 3;
  return 4;
}

export async function getGrades(userId: string, academicYear: number, locale: string): Promise<(SubjectGrades & { order: number })[]> {
  const [rows, targets, subjectRows] = await withUser(userId, (tx) =>
    Promise.all([
      tx.select().from(gradeEntries).where(and(eq(gradeEntries.userId, userId), eq(gradeEntries.academicYear, academicYear))).orderBy(asc(gradeEntries.date), asc(gradeEntries.createdAt)),
      tx.select().from(gradeTargets).where(and(eq(gradeTargets.userId, userId), eq(gradeTargets.academicYear, academicYear))),
      tx.select({ id: subjects.id, name: subjects.name, sortOrder: subjects.sortOrder }).from(subjects),
    ]),
  );
  const names = new Map(subjectRows.map((s) => [s.id, { name: pickLocalized(s.name, locale), order: s.sortOrder }]));
  const ids = new Set([...rows.map((r) => r.subjectId), ...targets.map((t) => t.subjectId)]);
  return [...ids]
    .map((subjectId) => {
      const quarters = {} as SubjectGrades["quarters"];
      for (const q of [1, 2, 3, 4] as const) {
        const entries = rows
          .filter((r) => r.subjectId === subjectId && r.quarter === q)
          .map((r) => ({ id: r.id, kind: r.kind, score: r.score, maxScore: r.maxScore, title: r.title, date: r.date, quarter: r.quarter }));
        quarters[q] = { entries, result: quarterResult(entries) };
      }
      const marks = ([1, 2, 3, 4] as const).map((q) => quarters[q].result?.mark).filter((m): m is Mark => m !== undefined);
      const target = targets.find((t) => t.subjectId === subjectId)?.target ?? null;
      return { subjectId, name: names.get(subjectId)?.name ?? "?", order: names.get(subjectId)?.order ?? 999, target: target as Mark | null, quarters, year: yearMark(marks) };
    })
    .sort((a, b) => a.order - b.order);
}
