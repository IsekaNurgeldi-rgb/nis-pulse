/** Shared reference data: cities, schools, classes. Readable by every signed-in user. */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt, type LocalizedText } from "./_helpers";
import { users } from "./auth";

export const cities = pgTable("cities", {
  id: id(),
  slug: text().notNull().unique(),
  name: jsonb().$type<LocalizedText>().notNull(),
  /** IANA zone. All of Kazakhstan is UTC+5 since 2024-03-01. */
  timezone: text().notNull().default("Asia/Almaty"),
  sortOrder: integer().notNull().default(0),
  createdAt: createdAt(),
});

export const schoolProfile = pgEnum("school_profile", ["phm", "chb", "ib", "other"]);

export const schools = pgTable(
  "schools",
  {
    id: id(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id, { onDelete: "restrict" }),
    slug: text().notNull().unique(),
    name: jsonb().$type<LocalizedText>().notNull(),
    profile: schoolProfile().notNull(),
    minGrade: smallint().notNull().default(7),
    maxGrade: smallint().notNull().default(12),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.cityId),
    check("schools_grade_range", sql`${t.minGrade} between 1 and 12 and ${t.maxGrade} between ${t.minGrade} and 12`),
  ],
);

export const classStatus = pgEnum("class_status", ["unverified", "verified", "archived"]);

/**
 * A class is (school, grade, letter, academic year). Students can create an
 * unverified class during onboarding through app.ensure_class(); school admins
 * verify or archive it.
 */
export const classes = pgTable(
  "classes",
  {
    id: id(),
    schoolId: uuid()
      .notNull()
      .references(() => schools.id, { onDelete: "restrict" }),
    grade: smallint().notNull(),
    letter: text().notNull(),
    /** Year the academic year starts in: 2026 means 2026–2027. */
    academicYear: smallint().notNull(),
    status: classStatus().notNull().default("unverified"),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("classes_school_grade_letter_year").on(t.schoolId, t.grade, t.letter, t.academicYear),
    index().on(t.schoolId, t.academicYear),
    check("classes_grade", sql`${t.grade} between 1 and 12`),
    check("classes_letter", sql`${t.letter} ~ '^[A-ZА-ЯЁӘҒҚҢӨҰҮҺІ]{1,2}$'`),
  ],
);
