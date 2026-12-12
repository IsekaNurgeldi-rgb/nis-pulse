GRANT SELECT, INSERT, UPDATE, DELETE ON ai_conversations, ai_messages, ai_memories TO nis_app;
--> statement-breakpoint
ALTER TABLE ai_conversations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_messages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_memories ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY ai_conversations_own ON ai_conversations FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY ai_messages_own ON ai_messages FOR ALL TO nis_app
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id() AND EXISTS (SELECT 1 FROM ai_conversations c WHERE c.id = conversation_id AND c.user_id = app.current_user_id()));
--> statement-breakpoint
CREATE POLICY ai_memories_own ON ai_memories FOR ALL TO nis_app
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());
