GRANT SELECT, INSERT, UPDATE, DELETE ON plants, focus_sessions TO nis_app;
--> statement-breakpoint
ALTER TABLE plants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE focus_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY plants_own ON plants FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY focus_sessions_own ON focus_sessions FOR ALL TO nis_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id() AND (plant_id IS NULL OR EXISTS (SELECT 1 FROM plants p WHERE p.id = plant_id AND p.user_id = app.current_user_id())));
