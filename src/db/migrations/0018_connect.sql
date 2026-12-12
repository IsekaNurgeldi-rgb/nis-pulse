CREATE TYPE "public"."connect_source" AS ENUM('none', 'official_nis', 'senim');--> statement-breakpoint
CREATE TYPE "public"."connect_source_status" AS ENUM('not_verified', 'awaiting_permission', 'verified', 'disabled');--> statement-breakpoint
CREATE TABLE "connect_school_sources" (
	"school_id" uuid PRIMARY KEY NOT NULL,
	"source" "connect_source" DEFAULT 'none' NOT NULL,
	"status" "connect_source_status" DEFAULT 'not_verified' NOT NULL,
	"note" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connect_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"demo_enabled" boolean DEFAULT true NOT NULL,
	"import_enabled" boolean DEFAULT true NOT NULL,
	"official_enabled" boolean DEFAULT false NOT NULL,
	"senim_enabled" boolean DEFAULT false NOT NULL,
	"pause_note" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connect_settings_singleton" CHECK ("connect_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "connect_stats" (
	"day" date NOT NULL,
	"provider" text NOT NULL,
	"outcome" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "connect_stats_day_provider_outcome_pk" PRIMARY KEY("day","provider","outcome")
);
--> statement-breakpoint
ALTER TABLE "connect_school_sources" ADD CONSTRAINT "connect_school_sources_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connect_school_sources" ADD CONSTRAINT "connect_school_sources_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connect_settings" ADD CONSTRAINT "connect_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;