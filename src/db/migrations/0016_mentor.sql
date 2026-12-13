CREATE TYPE "public"."calendar_status" AS ENUM('unconfirmed', 'confirmed');--> statement-breakpoint
CREATE TYPE "public"."feedback_category" AS ENUM('schedule', 'grades', 'ai', 'focus', 'design', 'auth', 'feature', 'other');--> statement-breakpoint
CREATE TYPE "public"."feedback_priority" AS ENUM('low', 'normal', 'high', 'critical');--> statement-breakpoint
CREATE TYPE "public"."feedback_status" AS ENUM('new', 'reviewing', 'in_progress', 'fixed', 'closed');--> statement-breakpoint
CREATE TYPE "public"."kb_chunk_kind" AS ENUM('program', 'objective', 'topic', 'criterion', 'descriptor', 'theory', 'formula', 'example', 'mistake');--> statement-breakpoint
CREATE TYPE "public"."period_kind" AS ENUM('quarter', 'holiday', 'day_off', 'workday');--> statement-breakpoint
CREATE TYPE "public"."plan_item_format" AS ENUM('learn', 'review', 'recall', 'practice', 'test', 'rest');--> statement-breakpoint
CREATE TYPE "public"."plan_item_status" AS ENUM('planned', 'done', 'skipped', 'declined');--> statement-breakpoint
CREATE TYPE "public"."plan_priority" AS ENUM('low', 'normal', 'high');--> statement-breakpoint
CREATE TYPE "public"."plan_status" AS ENUM('active', 'archived');--> statement-breakpoint
CREATE TABLE "academic_calendars" (
	"id" uuid PRIMARY KEY NOT NULL,
	"school_id" uuid,
	"academic_year" smallint NOT NULL,
	"status" "calendar_status" DEFAULT 'unconfirmed' NOT NULL,
	"source" text,
	"school_days_per_week" smallint DEFAULT 5 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_calendars_days" CHECK ("academic_calendars"."school_days_per_week" in (5, 6))
);
--> statement-breakpoint
CREATE TABLE "academic_periods" (
	"id" uuid PRIMARY KEY NOT NULL,
	"calendar_id" uuid NOT NULL,
	"kind" "period_kind" NOT NULL,
	"quarter" smallint,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_periods_range" CHECK ("academic_periods"."ends_on" >= "academic_periods"."starts_on"),
	CONSTRAINT "academic_periods_quarter" CHECK (("academic_periods"."kind" = 'quarter') = ("academic_periods"."quarter" is not null) and ("academic_periods"."quarter" is null or "academic_periods"."quarter" between 1 and 4)),
	CONSTRAINT "academic_periods_title" CHECK ("academic_periods"."title" is null or length("academic_periods"."title") <= 120)
);
--> statement-breakpoint
CREATE TABLE "feedback_attachments" (
	"report_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"mime" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_attachments_mime" CHECK ("feedback_attachments"."mime" in ('image/jpeg','image/png','image/webp')),
	CONSTRAINT "feedback_attachments_size" CHECK (octet_length("feedback_attachments"."data") <= 716800)
);
--> statement-breakpoint
CREATE TABLE "feedback_comments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"report_id" uuid NOT NULL,
	"author_id" uuid,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_comments_len" CHECK (length("feedback_comments"."text") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE "feedback_reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"public_id" text NOT NULL,
	"user_id" uuid,
	"category" "feedback_category" NOT NULL,
	"description" text NOT NULL,
	"expected" text,
	"tech_info" jsonb,
	"status" "feedback_status" DEFAULT 'new' NOT NULL,
	"priority" "feedback_priority" DEFAULT 'normal' NOT NULL,
	"duplicate_of" uuid,
	"has_screenshot" boolean DEFAULT false NOT NULL,
	"fixed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_reports_publicId_unique" UNIQUE("public_id"),
	CONSTRAINT "feedback_description_len" CHECK (length("feedback_reports"."description") between 10 and 4000),
	CONSTRAINT "feedback_expected_len" CHECK ("feedback_reports"."expected" is null or length("feedback_reports"."expected") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "kb_chunks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" uuid NOT NULL,
	"subject_id" uuid,
	"grade" smallint,
	"quarter" smallint,
	"objective" text,
	"kind" "kb_chunk_kind" NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"language" text DEFAULT 'ru' NOT NULL,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(objective, '') || ' ' || content)) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kb_chunks_grade" CHECK ("kb_chunks"."grade" is null or "kb_chunks"."grade" between 1 and 12),
	CONSTRAINT "kb_chunks_quarter" CHECK ("kb_chunks"."quarter" is null or "kb_chunks"."quarter" between 1 and 4),
	CONSTRAINT "kb_chunks_len" CHECK (length("kb_chunks"."content") <= 6000 and length("kb_chunks"."title") <= 300)
);
--> statement-breakpoint
CREATE TABLE "kb_sources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"url" text,
	"publisher" text,
	"license" text NOT NULL,
	"language" text DEFAULT 'ru' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kb_sources_url" CHECK ("kb_sources"."url" is null or "kb_sources"."url" ~ '^https://'),
	CONSTRAINT "kb_sources_lang" CHECK ("kb_sources"."language" in ('ru','kk','en'))
);
--> statement-breakpoint
CREATE TABLE "mentor_cache" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"inputs_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_plan_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"topic" text NOT NULL,
	"format" "plan_item_format" NOT NULL,
	"priority" "plan_priority" DEFAULT 'normal' NOT NULL,
	"minutes" smallint NOT NULL,
	"status" "plan_item_status" DEFAULT 'planned' NOT NULL,
	"focus_seconds" integer DEFAULT 0 NOT NULL,
	"understanding" smallint,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_items_minutes" CHECK ("study_plan_items"."minutes" between 0 and 240),
	CONSTRAINT "plan_items_understanding" CHECK ("study_plan_items"."understanding" is null or "study_plan_items"."understanding" between 1 and 5),
	CONSTRAINT "plan_items_topic_len" CHECK (length("study_plan_items"."topic") <= 200)
);
--> statement-breakpoint
CREATE TABLE "study_plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"assessment_id" uuid,
	"personal_assessment_id" uuid,
	"subject_id" uuid NOT NULL,
	"status" "plan_status" DEFAULT 'active' NOT NULL,
	"target_date" date NOT NULL,
	"daily_minutes" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_plans_target" CHECK (("study_plans"."assessment_id" is null) <> ("study_plans"."personal_assessment_id" is null)),
	CONSTRAINT "study_plans_minutes" CHECK ("study_plans"."daily_minutes" between 10 and 240)
);
--> statement-breakpoint
CREATE TABLE "topic_mastery" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"topic" text NOT NULL,
	"practice_correct" integer DEFAULT 0 NOT NULL,
	"practice_total" integer DEFAULT 0 NOT NULL,
	"self_rating" smallint,
	"last_reviewed_at" timestamp with time zone,
	"next_review_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "topic_mastery_rating" CHECK ("topic_mastery"."self_rating" is null or "topic_mastery"."self_rating" between 1 and 5),
	CONSTRAINT "topic_mastery_len" CHECK (length("topic_mastery"."topic") <= 200)
);
--> statement-breakpoint
ALTER TABLE "prep_topics" ALTER COLUMN "assessment_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "mentor_personalization" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "study_minutes_per_day" smallint DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD COLUMN "personal_assessment_id" uuid;--> statement-breakpoint
ALTER TABLE "prep_topics" ADD COLUMN "personal_assessment_id" uuid;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD COLUMN "plan_item_id" uuid;--> statement-breakpoint
ALTER TABLE "academic_calendars" ADD CONSTRAINT "academic_calendars_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_calendars" ADD CONSTRAINT "academic_calendars_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_periods" ADD CONSTRAINT "academic_periods_calendar_id_academic_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."academic_calendars"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_attachments" ADD CONSTRAINT "feedback_attachments_report_id_feedback_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."feedback_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_attachments" ADD CONSTRAINT "feedback_attachments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_comments" ADD CONSTRAINT "feedback_comments_report_id_feedback_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."feedback_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_comments" ADD CONSTRAINT "feedback_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_reports" ADD CONSTRAINT "feedback_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_reports" ADD CONSTRAINT "feedback_reports_duplicate_of_feedback_reports_id_fk" FOREIGN KEY ("duplicate_of") REFERENCES "public"."feedback_reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_chunks" ADD CONSTRAINT "kb_chunks_source_id_kb_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."kb_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_chunks" ADD CONSTRAINT "kb_chunks_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_sources" ADD CONSTRAINT "kb_sources_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_cache" ADD CONSTRAINT "mentor_cache_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plan_items" ADD CONSTRAINT "study_plan_items_plan_id_study_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."study_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plan_items" ADD CONSTRAINT "study_plan_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_personal_assessment_id_personal_assessments_id_fk" FOREIGN KEY ("personal_assessment_id") REFERENCES "public"."personal_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_mastery" ADD CONSTRAINT "topic_mastery_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_mastery" ADD CONSTRAINT "topic_mastery_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "academic_calendars_scope" ON "academic_calendars" USING btree (coalesce("school_id", '00000000-0000-0000-0000-000000000000'::uuid),"academic_year");--> statement-breakpoint
CREATE INDEX "academic_periods_calendar_id_starts_on_index" ON "academic_periods" USING btree ("calendar_id","starts_on");--> statement-breakpoint
CREATE INDEX "feedback_comments_report_id_created_at_index" ON "feedback_comments" USING btree ("report_id","created_at");--> statement-breakpoint
CREATE INDEX "feedback_reports_user_id_created_at_index" ON "feedback_reports" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "feedback_reports_status_created_at_index" ON "feedback_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "kb_chunks_subject_id_grade_quarter_index" ON "kb_chunks" USING btree ("subject_id","grade","quarter");--> statement-breakpoint
CREATE INDEX "kb_chunks_search" ON "kb_chunks" USING gin ("search");--> statement-breakpoint
CREATE UNIQUE INDEX "mentor_cache_key" ON "mentor_cache" USING btree ("user_id","kind");--> statement-breakpoint
CREATE INDEX "study_plan_items_plan_id_day_index" ON "study_plan_items" USING btree ("plan_id","day");--> statement-breakpoint
CREATE INDEX "study_plan_items_user_id_day_index" ON "study_plan_items" USING btree ("user_id","day");--> statement-breakpoint
CREATE INDEX "study_plans_user_id_status_index" ON "study_plans" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "study_plans_one_active" ON "study_plans" USING btree ("user_id",coalesce("assessment_id", "personal_assessment_id")) WHERE "study_plans"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "topic_mastery_key" ON "topic_mastery" USING btree ("user_id","subject_id",lower("topic"));--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD CONSTRAINT "practice_attempts_personal_assessment_id_personal_assessments_id_fk" FOREIGN KEY ("personal_assessment_id") REFERENCES "public"."personal_assessments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prep_topics" ADD CONSTRAINT "prep_topics_personal_assessment_id_personal_assessments_id_fk" FOREIGN KEY ("personal_assessment_id") REFERENCES "public"."personal_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_plan_item_id_study_plan_items_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "public"."study_plan_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prep_topics" ADD CONSTRAINT "prep_topics_target" CHECK (("prep_topics"."assessment_id" is null) <> ("prep_topics"."personal_assessment_id" is null));