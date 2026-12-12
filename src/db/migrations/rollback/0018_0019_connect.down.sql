-- Manual rollback for 0018_connect + 0019_connect_rls (run as nis_owner, then
-- delete the two rows from drizzle.__drizzle_migrations). Only drops NIS Connect
-- configuration; no student data lives in these tables.
BEGIN;
DROP FUNCTION IF EXISTS app.connect_bump(text, text);
DROP TABLE IF EXISTS connect_stats, connect_school_sources, connect_settings;
DROP TYPE IF EXISTS connect_source_status, connect_source;
COMMIT;
