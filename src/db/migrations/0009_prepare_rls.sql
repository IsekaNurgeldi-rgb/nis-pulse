GRANT SELECT, INSERT, UPDATE, DELETE ON materials, prep_topics, practice_attempts TO nis_app;
--> statement-breakpoint
ALTER TABLE materials ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE prep_topics ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE practice_attempts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Class materials: the class reads, its editors write. Personal: only the owner.
CREATE POLICY materials_read ON materials FOR SELECT TO nis_app
  USING (user_id = app.current_user_id() OR (class_id IS NOT NULL AND (class_id = app.current_class_id() OR app.is_class_editor(class_id))));
--> statement-breakpoint
CREATE POLICY materials_write ON materials FOR ALL TO nis_app
  USING (user_id = app.current_user_id() OR (class_id IS NOT NULL AND app.is_class_editor(class_id)))
  WITH CHECK ((user_id = app.current_user_id() AND class_id IS NULL) OR (user_id IS NULL AND class_id IS NOT NULL AND app.is_class_editor(class_id)));
--> statement-breakpoint
CREATE POLICY prep_topics_own ON prep_topics FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY practice_attempts_own ON practice_attempts FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
