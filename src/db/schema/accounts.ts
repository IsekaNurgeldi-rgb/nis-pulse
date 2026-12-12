/** Personal account data. Every table here has user_id and an RLS policy user_id = app.current_user_id(). */
import { sql } from "drizzle-orm";
import { boolean, check, index, pgEnum, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_helpers";
import { users } from "./auth";
import { classes, cities, schools } from "./reference";

export const locale = pgEnum("locale", ["ru", "kk", "en"]);
export const themePreference = pgEnum("theme_preference", ["light", "dark", "system"]);

export const userProfiles = pgTable(
  "user_profiles",
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    cityId: uuid().references(() => cities.id, { onDelete: "set null" }),
    schoolId: uuid().references(() => schools.id, { onDelete: "set null" }),
    classId: uuid().references(() => classes.id, { onDelete: "set null" }),
    /** Up to 5 short goals in the student's own words. */
    goals: text().array().notNull().default(sql`'{}'::text[]`),
    onboardedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.classId),
    check("user_profiles_goals_len", sql`cardinality(${t.goals}) <= 5`),
  ],
);

export const userSettings = pgTable("user_settings", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  uiLocale: locale().notNull().default("ru"),
  materialsLocale: locale().notNull().default("ru"),
  theme: themePreference().notNull().default("light"),
  /** The mentor may use grades, practice results and plans to personalise advice. */
  mentorPersonalization: boolean().notNull().default(true),
  /** Minutes a day the student can usually spend on preparation. */
  studyMinutesPerDay: smallint().notNull().default(60),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const consentKind = pgEnum("consent_kind", [
  "terms",
  "privacy",
  "parental",
  "ai_processing",
]);

/** Append-only consent log. Revoking sets revoked_at; a new grant is a new row. */
export const consents = pgTable(
  "consents",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: consentKind().notNull(),
    /** Version of the document the student agreed to. */
    version: text().notNull(),
    grantedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.userId, t.kind)],
);
