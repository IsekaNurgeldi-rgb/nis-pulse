-- Grades are personal: only their owner sees or changes them. Not even admins.
GRANT SELECT, INSERT, UPDATE, DELETE ON grade_entries, grade_targets TO nis_app;
--> statement-breakpoint
ALTER TABLE grade_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE grade_targets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY grade_entries_own ON grade_entries FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY grade_targets_own ON grade_targets FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
