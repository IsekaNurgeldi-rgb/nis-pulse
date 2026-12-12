/**
 * Academic calendar, bug reports, the mentor's knowledge base and study plans.
 * RLS in 0017_mentor_rls.sql.
 */
import { sql } from "drizzle-orm";
import { boolean, check, customType, date, index, integer, jsonb, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_helpers";
import { users } from "./auth";
import { schools } from "./reference";
import { assessments, personalAssessments, subjects } from "./schedule";

/* ───────────── Academic calendar ───────────── */

export const calendarStatus = pgEnum("calendar_status", ["unconfirmed", "confirmed"]);
/** quarter: a term; holiday: school holidays (каникулы); day_off: one non-school day (state holiday, transfer); workday: an extra school day (transfer to a weekend). */
export const periodKind = pgEnum("period_kind", ["quarter", "holiday", "day_off", "workday"]);

/**
 * One academic year's calendar. school_id null = the default for every NIS school;
 * a school's own calendar wins over the default.
 */
export const academicCalendars = pgTable(
  "academic_calendars",
  {
    id: id(),
    schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }),
    /** Year the academic year starts in: 2026 means 2026–2027. */
    academicYear: smallint().notNull(),
    status: calendarStatus().notNull().default("unconfirmed"),
    /** Where the dates come from (an official order, the school's letter). */
    source: text(),
    /** School days per week: 5 (Mon–Fri) or 6 (Mon–Sat). */
    schoolDaysPerWeek: smallint().notNull().default(5),
    updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("academic_calendars_scope").on(sql`coalesce(${t.schoolId}, '00000000-0000-0000-0000-000000000000'::uuid)`, t.academicYear),
    check("academic_calendars_days", sql`${t.schoolDaysPerWeek} in (5, 6)`),
  ],
);

export const academicPeriods = pgTable(
  "academic_periods",
  {
    id: id(),
    calendarId: uuid().notNull().references(() => academicCalendars.id, { onDelete: "cascade" }),
    kind: periodKind().notNull(),
    quarter: smallint(),
    startsOn: date().notNull(),
    endsOn: date().notNull(),
    title: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.calendarId, t.startsOn),
    check("academic_periods_range", sql`${t.endsOn} >= ${t.startsOn}`),
    check("academic_periods_quarter", sql`(${t.kind} = 'quarter') = (${t.quarter} is not null) and (${t.quarter} is null or ${t.quarter} between 1 and 4)`),
    check("academic_periods_title", sql`${t.title} is null or length(${t.title}) <= 120`),
  ],
);

/* ───────────── Bug reports ───────────── */

export const feedbackCategory = pgEnum("feedback_category", ["schedule", "grades", "ai", "focus", "design", "auth", "feature", "other"]);
export const feedbackStatus = pgEnum("feedback_status", ["new", "reviewing", "in_progress", "fixed", "closed"]);
export const feedbackPriority = pgEnum("feedback_priority", ["low", "normal", "high", "critical"]);

export type FeedbackTechInfo = { section: string; appVersion: string; browser: string; os: string; screen: string; at: string };

export const feedbackReports = pgTable(
  "feedback_reports",
  {
    id: id(),
    /** Short id shown to the student and admins, e.g. NP-7K3QX9. Not derived from personal data. */
    publicId: text().notNull().unique(),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    category: feedbackCategory().notNull(),
    description: text().notNull(),
    expected: text(),
    /** Only when the student allowed sending technical details. */
    techInfo: jsonb().$type<FeedbackTechInfo>(),
    status: feedbackStatus().notNull().default("new"),
    priority: feedbackPriority().notNull().default("normal"),
    duplicateOf: uuid().references((): AnyPgColumn => feedbackReports.id, { onDelete: "set null" }),
    hasScreenshot: boolean().notNull().default(false),
    fixedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.userId, t.createdAt),
    index().on(t.status, t.createdAt),
    check("feedback_description_len", sql`length(${t.description}) between 10 and 4000`),
    check("feedback_expected_len", sql`${t.expected} is null or length(${t.expected}) <= 2000`),
  ],
);

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** Screenshot of a report, re-encoded in the browser and checked by magic bytes on the server. */
export const feedbackAttachments = pgTable(
  "feedback_attachments",
  {
    reportId: uuid().primaryKey().references(() => feedbackReports.id, { onDelete: "cascade" }),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    mime: text().notNull(),
    data: bytea().notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("feedback_attachments_mime", sql`${t.mime} in ('image/jpeg','image/png','image/webp')`), check("feedback_attachments_size", sql`octet_length(${t.data}) <= 716800`)],
);

/** Internal admin notes; students never see them. */
export const feedbackComments = pgTable(
  "feedback_comments",
  {
    id: id(),
    reportId: uuid().notNull().references(() => feedbackReports.id, { onDelete: "cascade" }),
    authorId: uuid().references(() => users.id, { onDelete: "set null" }),
    text: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.reportId, t.createdAt), check("feedback_comments_len", sql`length(${t.text}) between 1 and 2000`)],
);

/* ───────────── Mentor knowledge base ───────────── */

export const kbChunkKind = pgEnum("kb_chunk_kind", ["program", "objective", "topic", "criterion", "descriptor", "theory", "formula", "example", "mistake"]);

/** A document the knowledge base is built from. Only legally available or permitted material. */
export const kbSources = pgTable("kb_sources", {
  id: id(),
  title: text().notNull(),
  url: text(),
  publisher: text(),
  /** Why we may use it: "public official document", "permission from …". Required. */
  license: text().notNull(),
  language: text().notNull().default("ru"),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [check("kb_sources_url", sql`${t.url} is null or ${t.url} ~ '^https://'`), check("kb_sources_lang", sql`${t.language} in ('ru','kk','en')`)]);

export const kbChunks = pgTable(
  "kb_chunks",
  {
    id: id(),
    sourceId: uuid().notNull().references(() => kbSources.id, { onDelete: "cascade" }),
    subjectId: uuid().references(() => subjects.id, { onDelete: "cascade" }),
    grade: smallint(),
    quarter: smallint(),
    /** Learning objective code as written in the programme, e.g. 8.2.1.3. */
    objective: text(),
    kind: kbChunkKind().notNull(),
    title: text().notNull(),
    content: text().notNull(),
    language: text().notNull().default("ru"),
    /** Full-text index (simple config works for ru/kk/en alike). */
    search: tsvector().generatedAlwaysAs(sql`to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(objective, '') || ' ' || content)`),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.subjectId, t.grade, t.quarter),
    index("kb_chunks_search").using("gin", t.search),
    check("kb_chunks_grade", sql`${t.grade} is null or ${t.grade} between 1 and 12`),
    check("kb_chunks_quarter", sql`${t.quarter} is null or ${t.quarter} between 1 and 4`),
    check("kb_chunks_len", sql`length(${t.content}) <= 6000 and length(${t.title}) <= 300`),
  ],
);

/* ───────────── Study plans and progress ───────────── */

export const planStatus = pgEnum("plan_status", ["active", "archived"]);
export const planItemFormat = pgEnum("plan_item_format", ["learn", "review", "recall", "practice", "test", "rest"]);
export const planItemStatus = pgEnum("plan_item_status", ["planned", "done", "skipped", "declined"]);
export const planPriority = pgEnum("plan_priority", ["low", "normal", "high"]);

/** A personal preparation plan for one СОР/СОЧ (class or the student's own). */
export const studyPlans = pgTable(
  "study_plans",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    assessmentId: uuid().references(() => assessments.id, { onDelete: "cascade" }),
    personalAssessmentId: uuid().references(() => personalAssessments.id, { onDelete: "cascade" }),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    status: planStatus().notNull().default("active"),
    /** Assessment date the plan was built for; a moved date triggers a re-plan. */
    targetDate: date().notNull(),
    /** Minutes a day the student said they can spend. */
    dailyMinutes: smallint().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.userId, t.status),
    uniqueIndex("study_plans_one_active").on(t.userId, sql`coalesce(${t.assessmentId}, ${t.personalAssessmentId})`).where(sql`${t.status} = 'active'`),
    check("study_plans_target", sql`(${t.assessmentId} is null) <> (${t.personalAssessmentId} is null)`),
    check("study_plans_minutes", sql`${t.dailyMinutes} between 10 and 240`),
  ],
);

export const studyPlanItems = pgTable(
  "study_plan_items",
  {
    id: id(),
    planId: uuid().notNull().references(() => studyPlans.id, { onDelete: "cascade" }),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    day: date().notNull(),
    sortOrder: smallint().notNull().default(0),
    topic: text().notNull(),
    format: planItemFormat().notNull(),
    priority: planPriority().notNull().default("normal"),
    minutes: smallint().notNull(),
    status: planItemStatus().notNull().default("planned"),
    /** Focus seconds spent on the item through Focus Garden. */
    focusSeconds: integer().notNull().default(0),
    /** The student's own rating of understanding after studying, 1–5. */
    understanding: smallint(),
    completedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.planId, t.day),
    index().on(t.userId, t.day),
    check("plan_items_minutes", sql`${t.minutes} between 0 and 240`),
    check("plan_items_understanding", sql`${t.understanding} is null or ${t.understanding} between 1 and 5`),
    check("plan_items_topic_len", sql`length(${t.topic}) <= 200`),
  ],
);

/**
 * What the mentor knows about a topic for this student: practice results,
 * self-rating and spaced-repetition dates. Never derived from grades alone.
 */
export const topicMastery = pgTable(
  "topic_mastery",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    subjectId: uuid().notNull().references(() => subjects.id, { onDelete: "cascade" }),
    topic: text().notNull(),
    practiceCorrect: integer().notNull().default(0),
    practiceTotal: integer().notNull().default(0),
    selfRating: smallint(),
    lastReviewedAt: timestamp({ withTimezone: true }),
    nextReviewOn: date(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("topic_mastery_key").on(t.userId, t.subjectId, sql`lower(${t.topic})`),
    check("topic_mastery_rating", sql`${t.selfRating} is null or ${t.selfRating} between 1 and 5`),
    check("topic_mastery_len", sql`length(${t.topic}) <= 200`),
  ],
);

/** Cached AI output (home tip), reused until the inputs it was built from change. */
export const mentorCache = pgTable(
  "mentor_cache",
  {
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text().notNull(),
    inputsHash: text().notNull(),
    payload: jsonb().$type<unknown>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("mentor_cache_key").on(t.userId, t.kind)],
);
