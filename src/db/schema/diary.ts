/**
 * My Diary: private notes, to-dos, personal events and reminders.
 * Owner-only RLS (0011_diary_rls.sql). The AI sees an entry only when ai_visible is true.
 */
import { sql } from "drizzle-orm";
import { boolean, check, date, index, pgEnum, pgTable, text, time, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_helpers";
import { users } from "./auth";

export const diaryKind = pgEnum("diary_kind", ["note", "todo", "event"]);
export const recurrence = pgEnum("recurrence", ["none", "daily", "weekly", "monthly"]);

export const diaryEntries = pgTable(
  "diary_entries",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: diaryKind().notNull(),
    title: text().notNull(),
    body: text(),
    category: text(),
    date: date(),
    startTime: time(),
    endTime: time(),
    recurrence: recurrence().notNull().default("none"),
    /** Last day a recurring event happens (inclusive). */
    repeatUntil: date(),
    doneAt: timestamp({ withTimezone: true }),
    /** Private by default; the student decides what Pulse AI may read. */
    aiVisible: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.userId, t.date),
    check("diary_title_len", sql`length(${t.title}) between 1 and 200`),
    check("diary_body_len", sql`${t.body} is null or length(${t.body}) <= 20000`),
    check("diary_event_date", sql`${t.kind} <> 'event' or ${t.date} is not null`),
  ],
);

export const reminders = pgTable(
  "reminders",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    entryId: uuid().references(() => diaryEntries.id, { onDelete: "cascade" }),
    title: text().notNull(),
    description: text(),
    /** Next time to fire (UTC). */
    remindAt: timestamp({ withTimezone: true }).notNull(),
    recurrence: recurrence().notNull().default("none"),
    sound: boolean().notNull().default(true),
    /** Fired and acknowledged (non-recurring). */
    doneAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId, t.remindAt), check("reminders_title_len", sql`length(${t.title}) between 1 and 200`)],
);
