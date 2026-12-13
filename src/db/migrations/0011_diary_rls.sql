GRANT SELECT, INSERT, UPDATE, DELETE ON diary_entries, reminders TO nis_app;
--> statement-breakpoint
ALTER TABLE diary_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY diary_entries_own ON diary_entries FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY reminders_own ON reminders FOR ALL TO nis_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id() AND (entry_id IS NULL OR EXISTS (SELECT 1 FROM diary_entries e WHERE e.id = entry_id AND e.user_id = app.current_user_id())));
