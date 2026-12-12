CREATE TYPE "public"."focus_method" AS ENUM('pomodoro', '52_17', 'flowtime', 'micro', 'deep', 'custom');--> statement-breakpoint
CREATE TYPE "public"."focus_status" AS ENUM('active', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."plant_species" AS ENUM('oak', 'sakura', 'spruce');--> statement-breakpoint
CREATE TABLE "focus_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"plant_id" uuid,
	"subject_id" uuid,
	"topic" text,
	"method" "focus_method" NOT NULL,
	"planned_seconds" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paused_at" timestamp with time zone,
	"paused_seconds" integer DEFAULT 0 NOT NULL,
	"ended_at" timestamp with time zone,
	"focused_seconds" integer,
	"status" "focus_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "focus_topic_len" CHECK ("focus_sessions"."topic" is null or length("focus_sessions"."topic") <= 200)
);
--> statement-breakpoint
CREATE TABLE "plants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"species" "plant_species" NOT NULL,
	"subject_id" uuid,
	"growth_seconds" integer DEFAULT 0 NOT NULL,
	"planted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"gardened_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_plant_id_plants_id_fk" FOREIGN KEY ("plant_id") REFERENCES "public"."plants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plants" ADD CONSTRAINT "plants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plants" ADD CONSTRAINT "plants_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "focus_sessions_user_id_started_at_index" ON "focus_sessions" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "focus_one_active" ON "focus_sessions" USING btree ("user_id") WHERE "focus_sessions"."status" = 'active';--> statement-breakpoint
CREATE INDEX "plants_user_id_index" ON "plants" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "plants_one_growing" ON "plants" USING btree ("user_id") WHERE "plants"."gardened_at" is null;