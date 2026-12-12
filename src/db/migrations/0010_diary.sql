CREATE TYPE "public"."diary_kind" AS ENUM('note', 'todo', 'event');--> statement-breakpoint
CREATE TYPE "public"."recurrence" AS ENUM('none', 'daily', 'weekly', 'monthly');--> statement-breakpoint
CREATE TABLE "diary_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "diary_kind" NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"category" text,
	"date" date,
	"start_time" time,
	"end_time" time,
	"recurrence" "recurrence" DEFAULT 'none' NOT NULL,
	"repeat_until" date,
	"done_at" timestamp with time zone,
	"ai_visible" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "diary_title_len" CHECK (length("diary_entries"."title") between 1 and 200),
	CONSTRAINT "diary_body_len" CHECK ("diary_entries"."body" is null or length("diary_entries"."body") <= 20000),
	CONSTRAINT "diary_event_date" CHECK ("diary_entries"."kind" <> 'event' or "diary_entries"."date" is not null)
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"entry_id" uuid,
	"title" text NOT NULL,
	"description" text,
	"remind_at" timestamp with time zone NOT NULL,
	"recurrence" "recurrence" DEFAULT 'none' NOT NULL,
	"sound" boolean DEFAULT true NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminders_title_len" CHECK (length("reminders"."title") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "diary_entries" ADD CONSTRAINT "diary_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_entry_id_diary_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."diary_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "diary_entries_user_id_date_index" ON "diary_entries" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "reminders_user_id_remind_at_index" ON "reminders" USING btree ("user_id","remind_at");