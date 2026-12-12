-- Academic calendar: everyone signed in reads it; platform admins edit the
-- default calendar, school admins edit their school's own one.
GRANT SELECT, INSERT, UPDATE, DELETE ON academic_calendars, academic_periods TO nis_app;
--> statement-breakpoint
ALTER TABLE academic_calendars ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE academic_periods ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY academic_calendars_read ON academic_calendars FOR SELECT TO nis_app USING (true);
--> statement-breakpoint
CREATE POLICY academic_calendars_write ON academic_calendars FOR ALL TO nis_app
  USING (app.is_platform_admin() OR (school_id IS NOT NULL AND app.is_school_admin(school_id)))
  WITH CHECK (app.is_platform_admin() OR (school_id IS NOT NULL AND app.is_school_admin(school_id)));
--> statement-breakpoint
CREATE POLICY academic_periods_read ON academic_periods FOR SELECT TO nis_app USING (true);
--> statement-breakpoint
CREATE POLICY academic_periods_write ON academic_periods FOR ALL TO nis_app
  USING (EXISTS (SELECT 1 FROM academic_calendars c WHERE c.id = calendar_id AND (app.is_platform_admin() OR (c.school_id IS NOT NULL AND app.is_school_admin(c.school_id)))))
  WITH CHECK (EXISTS (SELECT 1 FROM academic_calendars c WHERE c.id = calendar_id AND (app.is_platform_admin() OR (c.school_id IS NOT NULL AND app.is_school_admin(c.school_id)))));
--> statement-breakpoint

-- Bug reports: a student creates and reads their own; platform admins manage all.
GRANT SELECT, INSERT, UPDATE ON feedback_reports TO nis_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON feedback_attachments TO nis_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON feedback_comments TO nis_app;
--> statement-breakpoint
ALTER TABLE feedback_reports ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE feedback_attachments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE feedback_comments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY feedback_reports_read ON feedback_reports FOR SELECT TO nis_app
  USING (user_id = app.current_user_id() OR app.is_platform_admin());
--> statement-breakpoint
CREATE POLICY feedback_reports_insert ON feedback_reports FOR INSERT TO nis_app
  WITH CHECK (user_id = app.current_user_id() AND status = 'new' AND priority = 'normal' AND duplicate_of IS NULL AND fixed_at IS NULL);
--> statement-breakpoint
CREATE POLICY feedback_reports_admin ON feedback_reports FOR UPDATE TO nis_app
  USING (app.is_platform_admin()) WITH CHECK (app.is_platform_admin());
--> statement-breakpoint
CREATE POLICY feedback_attachments_read ON feedback_attachments FOR SELECT TO nis_app
  USING (user_id = app.current_user_id() OR app.is_platform_admin());
--> statement-breakpoint
CREATE POLICY feedback_attachments_insert ON feedback_attachments FOR INSERT TO nis_app
  WITH CHECK (user_id = app.current_user_id() AND EXISTS (SELECT 1 FROM feedback_reports r WHERE r.id = report_id AND r.user_id = app.current_user_id()));
--> statement-breakpoint
CREATE POLICY feedback_comments_admin ON feedback_comments FOR ALL TO nis_app
  USING (app.is_platform_admin()) WITH CHECK (app.is_platform_admin() AND author_id = app.current_user_id());
--> statement-breakpoint

-- Knowledge base: shared reading, platform admins curate.
GRANT SELECT, INSERT, UPDATE, DELETE ON kb_sources, kb_chunks TO nis_app;
--> statement-breakpoint
ALTER TABLE kb_sources ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE kb_chunks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY kb_sources_read ON kb_sources FOR SELECT TO nis_app USING (app.current_user_id() IS NOT NULL);
--> statement-breakpoint
CREATE POLICY kb_sources_admin ON kb_sources FOR ALL TO nis_app USING (app.is_platform_admin()) WITH CHECK (app.is_platform_admin());
--> statement-breakpoint
CREATE POLICY kb_chunks_read ON kb_chunks FOR SELECT TO nis_app USING (app.current_user_id() IS NOT NULL);
--> statement-breakpoint
CREATE POLICY kb_chunks_admin ON kb_chunks FOR ALL TO nis_app USING (app.is_platform_admin()) WITH CHECK (app.is_platform_admin());
--> statement-breakpoint

-- Study plans, mastery and mentor cache are private to the student.
GRANT SELECT, INSERT, UPDATE, DELETE ON study_plans, study_plan_items, topic_mastery, mentor_cache TO nis_app;
--> statement-breakpoint
ALTER TABLE study_plans ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE study_plan_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE topic_mastery ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE mentor_cache ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY study_plans_own ON study_plans FOR ALL TO nis_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id() AND (personal_assessment_id IS NULL OR EXISTS (SELECT 1 FROM personal_assessments p WHERE p.id = personal_assessment_id AND p.user_id = app.current_user_id())));
--> statement-breakpoint
CREATE POLICY study_plan_items_own ON study_plan_items FOR ALL TO nis_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id() AND EXISTS (SELECT 1 FROM study_plans p WHERE p.id = plan_id AND p.user_id = app.current_user_id()));
--> statement-breakpoint
CREATE POLICY topic_mastery_own ON topic_mastery FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY mentor_cache_own ON mentor_cache FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint

-- A focus session may only point at the student's own plan item.
DROP POLICY focus_sessions_own ON focus_sessions;
--> statement-breakpoint
CREATE POLICY focus_sessions_own ON focus_sessions FOR ALL TO nis_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id()
    AND (plant_id IS NULL OR EXISTS (SELECT 1 FROM plants p WHERE p.id = plant_id AND p.user_id = app.current_user_id()))
    AND (plan_item_id IS NULL OR EXISTS (SELECT 1 FROM study_plan_items i WHERE i.id = plan_item_id AND i.user_id = app.current_user_id())));
--> statement-breakpoint
-- Prep topics for the student's own assessments must point at their own rows.
DROP POLICY prep_topics_own ON prep_topics;
--> statement-breakpoint
CREATE POLICY prep_topics_own ON prep_topics FOR ALL TO nis_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id() AND (personal_assessment_id IS NULL OR EXISTS (SELECT 1 FROM personal_assessments p WHERE p.id = personal_assessment_id AND p.user_id = app.current_user_id())));
