/**
 * Grades a student enters for themselves (СОР and СОЧ results). Personal data:
 * only the owner can read or change them (RLS in 0005_grades_rls.sql).
 */
import { check, date, index, pgTable, smallint, text, uniqueIndex, uuid, numeric } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, id, updatedAt } from "./_helpers";
import { users } from "./auth";
import { assessmentKind, assessments, subjects } from "./schedule";

export const gradeEntries = pgTable(
  "grade_entries",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: uuid()
      .notNull()
      .references(() => subjects.id, { onDelete: "restrict" }),
    academicYear: smallint().notNull(),
    quarter: smallint().notNull(),
    kind: assessmentKind().notNull(),
    score: numeric({ precision: 6, scale: 2, mode: "number" }).notNull(),
    maxScore: numeric({ precision: 6, scale: 2, mode: "number" }).notNull(),
    title: text(),
    date: date(),
    /** Optional link to the scheduled СОР/СОЧ it belongs to. */
    assessmentId: uuid().references(() => assessments.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.userId, t.academicYear, t.quarter),
    check("grade_entries_quarter", sql`${t.quarter} between 1 and 4`),
    check("grade_entries_score", sql`${t.maxScore} > 0 and ${t.score} >= 0 and ${t.score} <= ${t.maxScore}`),
  ],
);


/** The grade a student aims for in a subject. */
export const gradeTargets = pgTable(
  "grade_targets",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: uuid()
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    academicYear: smallint().notNull(),
    target: smallint().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.userId, t.subjectId, t.academicYear),
    check("grade_targets_target", sql`${t.target} between 2 and 5`),
  ],
);
