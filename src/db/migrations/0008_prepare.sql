CREATE TYPE "public"."material_level" AS ENUM('basic', 'medium', 'advanced');--> statement-breakpoint
CREATE TYPE "public"."material_type" AS ENUM('video', 'theory', 'rules', 'formulas', 'notes', 'practice', 'test', 'flashcards', 'textbook', 'mistakes');--> statement-breakpoint
CREATE TYPE "public"."practice_mode" AS ENUM('diagnostic', 'practice', 'mock');--> statement-breakpoint
CREATE TABLE "materials" (
	"id" uuid PRIMARY KEY NOT NULL,
	"class_id" uuid,
	"user_id" uuid,
	"created_by" uuid,
	"subject_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"topic" text,
	"type" "material_type" NOT NULL,
	"language" text DEFAULT 'ru' NOT NULL,
	"level" "material_level",
	"minutes" smallint,
	"source" text,
	"url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "materials_owner" CHECK (("materials"."class_id" is null) <> ("materials"."user_id" is null)),
	CONSTRAINT "materials_url" CHECK ("materials"."url" is null or "materials"."url" ~ '^https://'),
	CONSTRAINT "materials_lang" CHECK ("materials"."language" in ('ru','kk','en'))
);
--> statement-breakpoint
CREATE TABLE "practice_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"assessment_id" uuid,
	"subject_id" uuid NOT NULL,
	"mode" "practice_mode" NOT NULL,
	"questions" jsonb NOT NULL,
	"answers" jsonb,
	"correct" integer,
	"gradable" integer,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prep_topics" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"title" text NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"weak" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "materials" ADD CONSTRAINT "materials_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materials" ADD CONSTRAINT "materials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materials" ADD CONSTRAINT "materials_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materials" ADD CONSTRAINT "materials_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD CONSTRAINT "practice_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD CONSTRAINT "practice_attempts_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD CONSTRAINT "practice_attempts_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prep_topics" ADD CONSTRAINT "prep_topics_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prep_topics" ADD CONSTRAINT "prep_topics_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "materials_class_id_subject_id_index" ON "materials" USING btree ("class_id","subject_id");--> statement-breakpoint
CREATE INDEX "materials_user_id_subject_id_index" ON "materials" USING btree ("user_id","subject_id");--> statement-breakpoint
CREATE INDEX "practice_attempts_user_id_assessment_id_index" ON "practice_attempts" USING btree ("user_id","assessment_id");--> statement-breakpoint
CREATE INDEX "prep_topics_user_id_assessment_id_index" ON "prep_topics" USING btree ("user_id","assessment_id");