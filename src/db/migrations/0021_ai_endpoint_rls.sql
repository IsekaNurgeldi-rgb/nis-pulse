-- Self-hosted model address and its per-run proxy token. The runtime role gets no
-- table access: it reads and writes only through these functions. The write is
-- called only by /api/ai/endpoint after checking the registration secret.
ALTER TABLE ai_endpoint ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_endpoint ADD CONSTRAINT ai_endpoint_single_row CHECK (id = 1);
--> statement-breakpoint
ALTER TABLE ai_endpoint ADD CONSTRAINT ai_endpoint_https CHECK (base_url ~ '^https://[^/]+/' AND length(base_url) <= 300);
--> statement-breakpoint
ALTER TABLE ai_endpoint ADD CONSTRAINT ai_endpoint_token CHECK (length(token) BETWEEN 32 AND 128);
--> statement-breakpoint
CREATE FUNCTION app.ai_endpoint() RETURNS TABLE (base_url text, token text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$ SELECT base_url, token FROM public.ai_endpoint WHERE id = 1 $$;
--> statement-breakpoint
CREATE FUNCTION app.set_ai_endpoint(p_url text, p_token text) RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
    INSERT INTO public.ai_endpoint (id, base_url, token, updated_at) VALUES (1, p_url, p_token, now())
    ON CONFLICT (id) DO UPDATE SET base_url = EXCLUDED.base_url, token = EXCLUDED.token, updated_at = now()
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.ai_endpoint(), app.set_ai_endpoint(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.ai_endpoint(), app.set_ai_endpoint(text, text) TO nis_app;
