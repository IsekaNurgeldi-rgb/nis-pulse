CREATE TABLE "personal_assessments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"kind" "assessment_kind" NOT NULL,
	"title" text,
	"date" date NOT NULL,
	"starts_at" time,
	"quarter" smallint,
	"room" text,
	"overrides_id" uuid,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_assessments_quarter" CHECK ("personal_assessments"."quarter" is null or "personal_assessments"."quarter" between 1 and 4)
);
--> statement-breakpoint
CREATE TABLE "personal_lessons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid,
	"weekday" smallint NOT NULL,
	"period" smallint NOT NULL,
	"starts_at" time NOT NULL,
	"ends_at" time NOT NULL,
	"room" text,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_lessons_weekday" CHECK ("personal_lessons"."weekday" between 1 and 7),
	CONSTRAINT "personal_lessons_period" CHECK ("personal_lessons"."period" between 0 and 15),
	CONSTRAINT "personal_lessons_time" CHECK ("personal_lessons"."ends_at" > "personal_lessons"."starts_at"),
	CONSTRAINT "personal_lessons_subject" CHECK ("personal_lessons"."hidden" or "personal_lessons"."subject_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "personal_assessments" ADD CONSTRAINT "personal_assessments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_assessments" ADD CONSTRAINT "personal_assessments_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_assessments" ADD CONSTRAINT "personal_assessments_overrides_id_assessments_id_fk" FOREIGN KEY ("overrides_id") REFERENCES "public"."assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_lessons" ADD CONSTRAINT "personal_lessons_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_lessons" ADD CONSTRAINT "personal_lessons_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_assessments_user_id_date_index" ON "personal_assessments" USING btree ("user_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "personal_assessments_user_id_overrides_id_index" ON "personal_assessments" USING btree ("user_id","overrides_id");--> statement-breakpoint
CREATE UNIQUE INDEX "personal_lessons_user_id_weekday_period_index" ON "personal_lessons" USING btree ("user_id","weekday","period");