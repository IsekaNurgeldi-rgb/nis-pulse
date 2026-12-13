/** Pulse AI: conversations and long-term memory. Personal data, owner-only RLS (0007_ai_rls.sql). */
import { sql } from "drizzle-orm";
import { check, index, jsonb, pgEnum, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_helpers";
import { users } from "./auth";

export const aiRole = pgEnum("ai_role", ["user", "assistant"]);

export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    title: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId, t.updatedAt)],
);

export const aiMessages = pgTable(
  "ai_messages",
  {
    id: id(),
    conversationId: uuid().notNull().references(() => aiConversations.id, { onDelete: "cascade" }),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    role: aiRole().notNull(),
    text: text().notNull(),
    /** Tools the assistant used to answer, shown to the student for transparency. */
    toolsUsed: jsonb().$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.conversationId, t.createdAt), check("ai_messages_len", sql`length(${t.text}) <= 20000`)],
);

/** Facts the student asked the assistant to remember. Always visible and deletable in the UI. */
export const aiMemories = pgTable(
  "ai_memories",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    fact: text().notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.userId), check("ai_memories_len", sql`length(${t.fact}) <= 500`)],
);

/**
 * Where the self-hosted model currently answers (e.g. a Cloudflare quick-tunnel URL
 * that changes on every restart of the student's Mac). One row; written only through
 * app.set_ai_endpoint() from the secret-protected /api/ai/endpoint route.
 */
export const aiEndpoint = pgTable("ai_endpoint", {
  id: smallint().primaryKey().default(1),
  baseUrl: text().notNull(),
  /** Per-run secret the model's auth proxy demands; rotated on every registration. */
  token: text().notNull(),
  updatedAt: updatedAt(),
});
