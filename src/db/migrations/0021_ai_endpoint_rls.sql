-- Self-hosted model address. The runtime role gets no table access at all: it reads
-- and writes only through these two functions. The write is called only by
-- /api/ai/endpoint after checking the AI_API_KEY secret; no student data here.
ALTER TABLE ai_endpoint ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_endpoint ADD CONSTRAINT ai_endpoint_single_row CHECK (id = 1);
--> statement-breakpoint
ALTER TABLE ai_endpoint ADD CONSTRAINT ai_endpoint_https CHECK (base_url ~ '^https://[^/]+/' AND length(base_url) <= 300);
--> statement-breakpoint
CREATE FUNCTION app.ai_endpoint() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$ SELECT base_url FROM public.ai_endpoint WHERE id = 1 $$;
--> statement-breakpoint
CREATE FUNCTION app.set_ai_endpoint(p_url text) RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
    INSERT INTO public.ai_endpoint (id, base_url, updated_at) VALUES (1, p_url, now())
    ON CONFLICT (id) DO UPDATE SET base_url = EXCLUDED.base_url, updated_at = now()
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.ai_endpoint(), app.set_ai_endpoint(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.ai_endpoint(), app.set_ai_endpoint(text) TO nis_app;
