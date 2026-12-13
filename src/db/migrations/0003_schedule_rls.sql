-- RLS for school information. Students read their own class; class editors and
-- school admins write it; import pipeline tables belong to school admins.

CREATE FUNCTION app.current_class_id() RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$ SELECT class_id FROM public.user_profiles WHERE user_id = app.current_user_id() $$;
--> statement-breakpoint
CREATE FUNCTION app.class_school_id(p_class_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$ SELECT school_id FROM public.classes WHERE id = p_class_id $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.current_class_id(), app.class_school_id(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_class_id(), app.class_school_id(uuid) TO nis_app;
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON subjects TO nis_app;
--> statement-breakpoint
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY subjects_read ON subjects FOR SELECT TO nis_app USING (true);
--> statement-breakpoint
CREATE POLICY subjects_admin ON subjects FOR ALL TO nis_app USING (app.is_platform_admin()) WITH CHECK (app.is_platform_admin());
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON schedule_sources, import_issues TO nis_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON import_runs, schedule_versions TO nis_app;
--> statement-breakpoint
ALTER TABLE schedule_sources ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE import_runs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE import_issues ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE schedule_versions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY sources_school_admin ON schedule_sources FOR ALL TO nis_app
  USING (app.is_school_admin(school_id)) WITH CHECK (app.is_school_admin(school_id));
--> statement-breakpoint
-- Students may see when their school's sources last synced (no URLs are secret,
-- but keep it to the own school).
CREATE POLICY sources_own_school_read ON schedule_sources FOR SELECT TO nis_app
  USING (school_id = app.class_school_id(app.current_class_id()));
--> statement-breakpoint
CREATE POLICY runs_school_admin ON import_runs FOR ALL TO nis_app
  USING (EXISTS (SELECT 1 FROM schedule_sources s WHERE s.id = source_id AND app.is_school_admin(s.school_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM schedule_sources s WHERE s.id = source_id AND app.is_school_admin(s.school_id)));
--> statement-breakpoint
CREATE POLICY issues_school_admin ON import_issues FOR ALL TO nis_app
  USING (app.is_school_admin(school_id)) WITH CHECK (app.is_school_admin(school_id));
--> statement-breakpoint
CREATE POLICY versions_school_admin ON schedule_versions FOR ALL TO nis_app
  USING (app.is_school_admin(app.class_school_id(class_id))) WITH CHECK (app.is_school_admin(app.class_school_id(class_id)));
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON lessons, assessments, homework TO nis_app;
--> statement-breakpoint
ALTER TABLE lessons ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE assessments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE homework ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lessons_class_read ON lessons FOR SELECT TO nis_app
  USING ((class_id = app.current_class_id() AND status = 'published') OR app.is_class_editor(class_id));
--> statement-breakpoint
CREATE POLICY lessons_editor ON lessons FOR ALL TO nis_app
  USING (app.is_class_editor(class_id)) WITH CHECK (app.is_class_editor(class_id));
--> statement-breakpoint
CREATE POLICY assessments_class_read ON assessments FOR SELECT TO nis_app
  USING ((class_id = app.current_class_id() AND status = 'published') OR app.is_class_editor(class_id));
--> statement-breakpoint
CREATE POLICY assessments_editor ON assessments FOR ALL TO nis_app
  USING (app.is_class_editor(class_id)) WITH CHECK (app.is_class_editor(class_id));
--> statement-breakpoint
CREATE POLICY homework_class_read ON homework FOR SELECT TO nis_app
  USING (class_id = app.current_class_id() OR app.is_class_editor(class_id));
--> statement-breakpoint
CREATE POLICY homework_editor ON homework FOR ALL TO nis_app
  USING (app.is_class_editor(class_id)) WITH CHECK (app.is_class_editor(class_id));
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON homework_status, personal_tasks TO nis_app;
--> statement-breakpoint
ALTER TABLE homework_status ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE personal_tasks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY homework_status_own ON homework_status FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY personal_tasks_own ON personal_tasks FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint

-- Class letters are stored in Latin form so "10А" (Cyrillic) and "10A" (Latin)
-- are one class. Same normalisation as normalizeClassLetter() in the app.
CREATE OR REPLACE FUNCTION app.ensure_class(p_new_id uuid, p_school_id uuid, p_grade smallint, p_letter text, p_academic_year smallint)
  RETURNS uuid
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
  DECLARE
    v_school public.schools%ROWTYPE;
    v_id uuid;
    v_letter text := translate(upper(btrim(p_letter)), 'АВСЕНКМОРТХ', 'ABCEHKMOPTX');
  BEGIN
    IF app.current_user_id() IS NULL THEN
      RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO v_school FROM public.schools WHERE id = p_school_id AND is_active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown school' USING ERRCODE = '22023';
    END IF;
    IF p_grade < v_school.min_grade OR p_grade > v_school.max_grade THEN
      RAISE EXCEPTION 'grade out of range for school' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.classes (id, school_id, grade, letter, academic_year, status, created_by)
      VALUES (p_new_id, p_school_id, p_grade, v_letter, p_academic_year,
              CASE WHEN app.is_school_admin(p_school_id) THEN 'verified'::class_status ELSE 'unverified'::class_status END,
              app.current_user_id())
      ON CONFLICT ON CONSTRAINT classes_school_grade_letter_year DO NOTHING;
    SELECT id INTO v_id FROM public.classes
      WHERE school_id = p_school_id AND grade = p_grade AND letter = v_letter AND academic_year = p_academic_year;
    RETURN v_id;
  END
  $$;
--> statement-breakpoint

-- For the periodic sync job, which has no signed-in user: returns only ids and
-- the admin who added each source. The import itself then runs as that admin.
CREATE FUNCTION app.sources_due_for_sync() RETURNS TABLE (id uuid, created_by uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$ SELECT id, created_by FROM public.schedule_sources WHERE enabled AND url IS NOT NULL AND created_by IS NOT NULL $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.sources_due_for_sync() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.sources_due_for_sync() TO nis_app;
