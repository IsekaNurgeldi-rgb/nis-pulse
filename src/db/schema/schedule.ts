/**
 * School information: subjects, weekly lessons, СОР/СОЧ, homework and the
 * import pipeline that fills them from official sources.
 */
import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uuid,
  boolean,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt, type LocalizedText } from "./_helpers";
import { users } from "./auth";
import { classes, schools } from "./reference";

export const subjects = pgTable("subjects", {
  id: id(),
  code: text().notNull().unique(),
  name: jsonb().$type<LocalizedText>().notNull(),
  /** Extra spellings used by schools (lower-case), for import matching. */
  aliases: text().array().notNull().default(sql`'{}'::text[]`),
  sortOrder: integer().notNull().default(0),
  createdAt: createdAt(),
});

export const sourceKind = pgEnum("source_kind", ["lessons", "assessments"]);
export const sourceFormat = pgEnum("source_format", ["csv", "google_sheets"]);

export const scheduleSources = pgTable(
  "schedule_sources",
  {
    id: id(),
    schoolId: uuid()
      .notNull()
      .references(() => schools.id, { onDelete: "cascade" }),
    kind: sourceKind().notNull(),
    format: sourceFormat().notNull(),
    title: text().notNull(),
    /** Public URL for google_sheets / csv links; null for uploaded files. */
    url: text(),
    enabled: boolean().notNull().default(true),
    lastContentHash: text(),
    lastSyncedAt: timestamp({ withTimezone: true }),
    lastStatus: text(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.schoolId)],
);

export const importStatus = pgEnum("import_status", ["success", "needs_review", "unchanged", "failed"]);

export const importRuns = pgTable(
  "import_runs",
  {
    id: id(),
    sourceId: uuid()
      .notNull()
      .references(() => scheduleSources.id, { onDelete: "cascade" }),
    status: importStatus().notNull(),
    trigger: text().notNull(),
    rowsTotal: integer().notNull().default(0),
    rowsPublished: integer().notNull().default(0),
    rowsReview: integer().notNull().default(0),
    error: text(),
    contentHash: text(),
    startedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.sourceId, t.createdAt)],
);

export const issueStatus = pgEnum("issue_status", ["open", "resolved", "dismissed"]);

export const importIssues = pgTable(
  "import_issues",
  {
    id: id(),
    runId: uuid()
      .notNull()
      .references(() => importRuns.id, { onDelete: "cascade" }),
    schoolId: uuid()
      .notNull()
      .references(() => schools.id, { onDelete: "cascade" }),
    rowNumber: integer().notNull(),
    raw: jsonb().$type<Record<string, string>>().notNull(),
    reason: text().notNull(),
    status: issueStatus().notNull().default("open"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.schoolId, t.status)],
);

export const publishStatus = pgEnum("publish_status", ["draft", "published"]);

/** Weekly lesson template of a class: weekday 1 = Monday. Times are local school time. */
export const lessons = pgTable(
  "lessons",
  {
    id: id(),
    classId: uuid()
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    subjectId: uuid()
      .notNull()
      .references(() => subjects.id, { onDelete: "restrict" }),
    weekday: smallint().notNull(),
    period: smallint().notNull(),
    startsAt: time().notNull(),
    endsAt: time().notNull(),
    room: text(),
    sourceId: uuid().references(() => scheduleSources.id, { onDelete: "set null" }),
    status: publishStatus().notNull().default("published"),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index().on(t.classId, t.weekday),
    check("lessons_weekday", sql`${t.weekday} between 1 and 7`),
    check("lessons_period", sql`${t.period} between 0 and 15`),
    check("lessons_time", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const assessmentKind = pgEnum("assessment_kind", ["sor", "soch"]);

/** СОР (summative for a unit) and СОЧ (summative for a term). */
export const assessments = pgTable(
  "assessments",
  {
    id: id(),
    classId: uuid()
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    subjectId: uuid()
      .notNull()
      .references(() => subjects.id, { onDelete: "restrict" }),
    kind: assessmentKind().notNull(),
    title: text(),
    date: date().notNull(),
    startsAt: time(),
    quarter: smallint(),
    room: text(),
    sourceId: uuid().references(() => scheduleSources.id, { onDelete: "set null" }),
    status: publishStatus().notNull().default("published"),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.classId, t.date), check("assessments_quarter", sql`${t.quarter} is null or ${t.quarter} between 1 and 4`)],
);

/** Snapshot of a class schedule before each import replaced it. Never deleted. */
export const scheduleVersions = pgTable(
  "schedule_versions",
  {
    id: id(),
    classId: uuid()
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    kind: sourceKind().notNull(),
    runId: uuid().references(() => importRuns.id, { onDelete: "set null" }),
    snapshot: jsonb().$type<unknown[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.classId, t.createdAt)],
);

/** Homework shared by a class. Added by class editors and school admins. */
export const homework = pgTable(
  "homework",
  {
    id: id(),
    classId: uuid()
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    subjectId: uuid().references(() => subjects.id, { onDelete: "set null" }),
    title: text().notNull(),
    description: text(),
    dueDate: date(),
    links: text().array().notNull().default(sql`'{}'::text[]`),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.classId, t.dueDate)],
);

/** A student's own "done" mark on class homework. */
export const homeworkStatus = pgTable(
  "homework_status",
  {
    homeworkId: uuid()
      .notNull()
      .references(() => homework.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    doneAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.homeworkId, t.userId] }), index().on(t.userId)],
);

/** Tasks a student creates for themselves (or their AI agent does, later). */
export const personalTasks = pgTable(
  "personal_tasks",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: uuid().references(() => subjects.id, { onDelete: "set null" }),
    title: text().notNull(),
    description: text(),
    dueDate: date(),
    links: text().array().notNull().default(sql`'{}'::text[]`),
    doneAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId, t.dueDate)],
);


/**
 * A student's own changes to the weekly lessons. A row for (weekday, period)
 * replaces the class lesson in that slot for this student only; `hidden`
 * removes the slot. Works without any admin-connected source.
 */
export const personalLessons = pgTable(
  "personal_lessons",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: uuid().references(() => subjects.id, { onDelete: "cascade" }),
    weekday: smallint().notNull(),
    period: smallint().notNull(),
    startsAt: time().notNull(),
    endsAt: time().notNull(),
    room: text(),
    hidden: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.userId, t.weekday, t.period),
    check("personal_lessons_weekday", sql`${t.weekday} between 1 and 7`),
    check("personal_lessons_period", sql`${t.period} between 0 and 15`),
    check("personal_lessons_time", sql`${t.endsAt} > ${t.startsAt}`),
    check("personal_lessons_subject", sql`${t.hidden} or ${t.subjectId} is not null`),
  ],
);

/**
 * A student's own СОР/СОЧ. With `overridesId` it replaces (or, with `hidden`,
 * hides) a class assessment for this student only.
 */
export const personalAssessments = pgTable(
  "personal_assessments",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: uuid()
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    kind: assessmentKind().notNull(),
    title: text(),
    date: date().notNull(),
    startsAt: time(),
    quarter: smallint(),
    room: text(),
    overridesId: uuid().references(() => assessments.id, { onDelete: "cascade" }),
    hidden: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.userId, t.date),
    uniqueIndex().on(t.userId, t.overridesId),
    check("personal_assessments_quarter", sql`${t.quarter} is null or ${t.quarter} between 1 and 4`),
  ],
);
