-- Manual rollback for 0016_mentor + 0017_mentor_rls (run as nis_owner, then
-- delete the two rows from drizzle.__drizzle_migrations). Drops only the new
-- tables and columns; existing student data in older tables stays.
BEGIN;
DROP POLICY IF EXISTS focus_sessions_own ON focus_sessions;
CREATE POLICY focus_sessions_own ON focus_sessions FOR ALL TO nis_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id() AND (plant_id IS NULL OR EXISTS (SELECT 1 FROM plants p WHERE p.id = plant_id AND p.user_id = app.current_user_id())));
DROP POLICY IF EXISTS prep_topics_own ON prep_topics;
CREATE POLICY prep_topics_own ON prep_topics FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
ALTER TABLE focus_sessions DROP COLUMN IF EXISTS plan_item_id;
ALTER TABLE prep_topics DROP CONSTRAINT IF EXISTS prep_topics_target;
DELETE FROM prep_topics WHERE assessment_id IS NULL;
ALTER TABLE prep_topics DROP COLUMN IF EXISTS personal_assessment_id;
ALTER TABLE prep_topics ALTER COLUMN assessment_id SET NOT NULL;
ALTER TABLE practice_attempts DROP COLUMN IF EXISTS personal_assessment_id;
ALTER TABLE user_settings DROP COLUMN IF EXISTS mentor_personalization, DROP COLUMN IF EXISTS study_minutes_per_day;
DROP TABLE IF EXISTS mentor_cache, topic_mastery, study_plan_items, study_plans, kb_chunks, kb_sources, feedback_comments, feedback_attachments, feedback_reports, academic_periods, academic_calendars;
DROP TYPE IF EXISTS plan_priority, plan_item_status, plan_item_format, plan_status, kb_chunk_kind, feedback_priority, feedback_status, feedback_category, period_kind, calendar_status;
COMMIT;
