/**
 * Elevated roles. "student" is implicit for every account and is not stored.
 * A role is granted on a scope: a class, a school, or the whole platform.
 */
import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgTable, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id } from "./_helpers";
import { users } from "./auth";
import { classes, schools } from "./reference";

export const elevatedRole = pgEnum("elevated_role", [
  "class_editor",
  "school_admin",
  "platform_admin",
]);

export const roleAssignments = pgTable(
  "role_assignments",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: elevatedRole().notNull(),
    schoolId: uuid().references(() => schools.id, { onDelete: "cascade" }),
    classId: uuid().references(() => classes.id, { onDelete: "cascade" }),
    grantedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.userId),
    uniqueIndex("role_assignments_unique").on(
      t.userId,
      t.role,
      sql`coalesce(${t.schoolId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      sql`coalesce(${t.classId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
    ),
    check(
      "role_assignments_scope",
      sql`(${t.role} = 'platform_admin' and ${t.schoolId} is null and ${t.classId} is null)
       or (${t.role} = 'school_admin' and ${t.schoolId} is not null and ${t.classId} is null)
       or (${t.role} = 'class_editor' and ${t.classId} is not null and ${t.schoolId} is null)`,
    ),
  ],
);
