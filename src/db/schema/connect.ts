/**
 * NIS Connect configuration (platform-wide, no student data). RLS in 0019_connect_rls.sql.
 * Zero retention: grades fetched or imported in Mode B are never stored here or anywhere else.
 */
import { sql } from "drizzle-orm";
import { boolean, check, date, integer, pgEnum, pgTable, primaryKey, smallint, text, uuid } from "drizzle-orm/pg-core";
import { updatedAt } from "./_helpers";
import { users } from "./auth";
import { schools } from "./reference";

/** Single row (id = 1): module switches set by platform admins. */
export const connectSettings = pgTable(
  "connect_settings",
  {
    id: smallint().primaryKey().default(1),
    /** Master switch: false hides Mode B for everyone (manual grades keep working). */
    enabled: boolean().notNull().default(true),
    demoEnabled: boolean().notNull().default(true),
    importEnabled: boolean().notNull().default(true),
    /** Real school sources stay off until NIS grants access and an adapter exists. */
    officialEnabled: boolean().notNull().default(false),
    senimEnabled: boolean().notNull().default(false),
    /** Shown to students while the module is paused. */
    pauseNote: text(),
    updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedAt: updatedAt(),
  },
  (t) => [check("connect_settings_singleton", sql`${t.id} = 1`)],
);

export const connectSource = pgEnum("connect_source", ["none", "official_nis", "senim"]);
export const connectSourceStatus = pgEnum("connect_source_status", ["not_verified", "awaiting_permission", "verified", "disabled"]);

/** Per-school integration status. A school without a row is "not verified". */
export const connectSchoolSources = pgTable("connect_school_sources", {
  schoolId: uuid()
    .primaryKey()
    .references(() => schools.id, { onDelete: "cascade" }),
  source: connectSource().notNull().default("none"),
  status: connectSourceStatus().notNull().default("not_verified"),
  note: text(),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
});

/** Anonymous daily counters: no user id, no grades, only provider + outcome code. */
export const connectStats = pgTable(
  "connect_stats",
  {
    day: date().notNull(),
    provider: text().notNull(),
    outcome: text().notNull(),
    count: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.provider, t.outcome] })],
);

