-- Manual rollback for 0020_ai_endpoint, 0021_ai_endpoint_rls and 0022_ai_endpoint_token (run as nis_owner, then
-- delete the three rows from drizzle.__drizzle_migrations). Holds only a model URL.
BEGIN;
DROP FUNCTION IF EXISTS app.set_ai_endpoint(text, text);
DROP FUNCTION IF EXISTS app.ai_endpoint();
DROP TABLE IF EXISTS ai_endpoint;
COMMIT;
