-- NIS Connect: platform-wide switches and school statuses are readable by any
-- signed-in user and editable only by platform admins. Stats hold no personal
-- data and are written only through app.connect_bump (validated codes).
INSERT INTO connect_settings (id) VALUES (1) ON CONFLICT DO NOTHING;
--> statement-breakpoint
GRANT SELECT, UPDATE ON connect_settings TO nis_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON connect_school_sources TO nis_app;
--> statement-breakpoint
GRANT SELECT ON connect_stats TO nis_app;
--> statement-breakpoint
ALTER TABLE connect_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE connect_school_sources ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE connect_stats ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY connect_settings_read ON connect_settings FOR SELECT TO nis_app USING (app.current_user_id() IS NOT NULL);
--> statement-breakpoint
CREATE POLICY connect_settings_admin ON connect_settings FOR UPDATE TO nis_app USING (app.is_platform_admin()) WITH CHECK (app.is_platform_admin());
--> statement-breakpoint
CREATE POLICY connect_school_sources_read ON connect_school_sources FOR SELECT TO nis_app USING (app.current_user_id() IS NOT NULL);
--> statement-breakpoint
-- "verified" needs a working, permitted adapter; none exists yet, so the database refuses it too.
CREATE POLICY connect_school_sources_admin ON connect_school_sources FOR ALL TO nis_app
  USING (app.is_platform_admin()) WITH CHECK (app.is_platform_admin() AND status <> 'verified');
--> statement-breakpoint
CREATE POLICY connect_stats_admin ON connect_stats FOR SELECT TO nis_app USING (app.is_platform_admin());
--> statement-breakpoint
CREATE FUNCTION app.connect_bump(p_provider text, p_outcome text) RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
    INSERT INTO public.connect_stats (day, provider, outcome, count)
    SELECT (now() AT TIME ZONE 'Asia/Almaty')::date, p_provider, p_outcome, 1
    WHERE app.current_user_id() IS NOT NULL
      AND p_provider IN ('import', 'demo', 'official_nis', 'senim')
      AND p_outcome IN ('ok', 'empty', 'offline', 'disabled', 'unavailable', 'expired', 'saved_manual', 'error')
    ON CONFLICT (day, provider, outcome) DO UPDATE SET count = public.connect_stats.count + 1
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.connect_bump(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.connect_bump(text, text) TO nis_app;
