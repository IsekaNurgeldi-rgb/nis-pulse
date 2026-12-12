/** Focus Garden: plants grown by focus sessions. Owner-only RLS (0013_focus_rls.sql). */
import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_helpers";
import { users } from "./auth";
import { studyPlanItems } from "./mentor";
import { subjects } from "./schedule";

export const plantSpecies = pgEnum("plant_species", ["oak", "sakura", "spruce"]);
export const focusMethod = pgEnum("focus_method", ["pomodoro", "52_17", "flowtime", "micro", "deep", "custom"]);
export const focusStatus = pgEnum("focus_status", ["active", "completed", "cancelled"]);

export const plants = pgTable(
  "plants",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    species: plantSpecies().notNull(),
    subjectId: uuid().references(() => subjects.id, { onDelete: "set null" }),
    /** Focus seconds that count toward growth (capped per session). */
    growthSeconds: integer().notNull().default(0),
    plantedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Set when the grown tree is moved to the garden. */
    gardenedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId), uniqueIndex("plants_one_growing").on(t.userId).where(sql`${t.gardenedAt} is null`)],
);

export const focusSessions = pgTable(
  "focus_sessions",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    plantId: uuid().references(() => plants.id, { onDelete: "set null" }),
    subjectId: uuid().references(() => subjects.id, { onDelete: "set null" }),
    topic: text(),
    /** Set when the session was started from a study plan item. */
    planItemId: uuid().references(() => studyPlanItems.id, { onDelete: "set null" }),
    method: focusMethod().notNull(),
    /** Planned focus length; null for Flowtime. */
    plannedSeconds: integer(),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    pausedAt: timestamp({ withTimezone: true }),
    pausedSeconds: integer().notNull().default(0),
    endedAt: timestamp({ withTimezone: true }),
    focusedSeconds: integer(),
    status: focusStatus().notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.userId, t.startedAt),
    uniqueIndex("focus_one_active").on(t.userId).where(sql`${t.status} = 'active'`),
    check("focus_topic_len", sql`${t.topic} is null or length(${t.topic}) <= 200`),
  ],
);
