CREATE TABLE "grade_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"academic_year" smallint NOT NULL,
	"quarter" smallint NOT NULL,
	"kind" "assessment_kind" NOT NULL,
	"score" numeric(6, 2) NOT NULL,
	"max_score" numeric(6, 2) NOT NULL,
	"title" text,
	"date" date,
	"assessment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grade_entries_quarter" CHECK ("grade_entries"."quarter" between 1 and 4),
	CONSTRAINT "grade_entries_score" CHECK ("grade_entries"."max_score" > 0 and "grade_entries"."score" >= 0 and "grade_entries"."score" <= "grade_entries"."max_score")
);
--> statement-breakpoint
CREATE TABLE "grade_targets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"academic_year" smallint NOT NULL,
	"target" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grade_targets_target" CHECK ("grade_targets"."target" between 2 and 5)
);
--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_entries" ADD CONSTRAINT "grade_entries_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_targets" ADD CONSTRAINT "grade_targets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_targets" ADD CONSTRAINT "grade_targets_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "grade_entries_user_id_academic_year_quarter_index" ON "grade_entries" USING btree ("user_id","academic_year","quarter");--> statement-breakpoint
CREATE UNIQUE INDEX "grade_targets_user_id_subject_id_academic_year_index" ON "grade_targets" USING btree ("user_id","subject_id","academic_year");