/**
 * Study materials and Exam Mode (preparation for СОР/СОЧ).
 * Materials: class-wide ones are added by class editors (verified), personal ones by the student.
 * Prep topics and practice attempts are personal (RLS in 0009_prepare_rls.sql).
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_helpers";
import { users } from "./auth";
import { classes } from "./reference";
import { assessments, personalAssessments, subjects } from "./schedule";

export const materialType = pgEnum("material_type", ["video", "theory", "rules", "formulas", "notes", "practice", "test", "flashcards", "textbook", "mistakes"]);
export const materialLevel = pgEnum("material_level", ["basic", "medium", "advanced"]);

export const materials = pgTable(
  "materials",
  {
    id: id(),
    /** Set for class materials; null for personal ones. */
    classId: uuid().references(() => classes.id, { onDelete: "cascade" }),
    /** Owner of a personal material; null for class materials. */
    userId: uuid().references(() => users.id, { onDelete: "cascade" }),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    title: text().notNull(),
    description: text(),
    topic: text(),
    type: materialType().notNull(),
    language: text().notNull().default("ru"),
    level: materialLevel(),
    minutes: smallint(),
    source: text(),
    url: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.classId, t.subjectId),
    index().on(t.userId, t.subjectId),
    check("materials_owner", sql`(${t.classId} is null) <> (${t.userId} is null)`),
    check("materials_url", sql`${t.url} is null or ${t.url} ~ '^https://'`),
    check("materials_lang", sql`${t.language} in ('ru','kk','en')`),
  ],
);

/** Topics a student plans to revise for an assessment, with done marks. */
export const prepTopics = pgTable(
  "prep_topics",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    assessmentId: uuid().references(() => assessments.id, { onDelete: "cascade" }),
    /** Set instead of assessmentId for the student's own СОР/СОЧ. */
    personalAssessmentId: uuid().references(() => personalAssessments.id, { onDelete: "cascade" }),
    title: text().notNull(),
    done: boolean().notNull().default(false),
    /** Set when a diagnostic marks the topic as weak. */
    weak: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.assessmentId), check("prep_topics_target", sql`(${t.assessmentId} is null) <> (${t.personalAssessmentId} is null)`)],
);

export type PracticeQuestion =
  | { kind: "choice"; topic: string; prompt: string; options: string[]; answer: number; explanation: string }
  | { kind: "numeric"; topic: string; prompt: string; answer: number; tolerance: number; explanation: string }
  | { kind: "open"; topic: string; prompt: string; sample: string; explanation: string };

export const practiceMode = pgEnum("practice_mode", ["diagnostic", "practice", "mock"]);

/** AI-generated practice work and the student's answers. */
export const practiceAttempts = pgTable(
  "practice_attempts",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    assessmentId: uuid().references(() => assessments.id, { onDelete: "set null" }),
    personalAssessmentId: uuid().references(() => personalAssessments.id, { onDelete: "set null" }),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    mode: practiceMode().notNull(),
    questions: jsonb().$type<PracticeQuestion[]>().notNull(),
    answers: jsonb().$type<(string | number | null)[]>(),
    correct: integer(),
    gradable: integer(),
    finishedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.assessmentId)],
);
