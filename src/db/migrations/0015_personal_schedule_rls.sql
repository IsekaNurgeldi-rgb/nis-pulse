-- A student's own schedule changes are private to them.
GRANT SELECT, INSERT, UPDATE, DELETE ON personal_lessons, personal_assessments TO nis_app;
--> statement-breakpoint
ALTER TABLE personal_lessons ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE personal_assessments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY personal_lessons_own ON personal_lessons FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY personal_assessments_own ON personal_assessments FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
