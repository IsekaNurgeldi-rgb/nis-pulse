CREATE TABLE "ai_endpoint" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"base_url" text NOT NULL,
	"token" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
