import "server-only";
import { desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, withUser } from "@/db";
import { auditLogs, classes, roleAssignments, schools, users } from "@/db/schema";

export const USERS_PAGE_SIZE = 25;

/**
 * Account list for platform admins: name, email, sign-up date and roles only.
 * Grades, diaries, AI chats and memory are never part of this query.
 */
export async function listUsersForAdmin(adminId: string, search: string, page: number) {
  const q = search.trim();
  const where = q ? or(ilike(users.email, `%${q}%`), ilike(users.name, `%${q}%`)) : undefined;
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt })
    .from(users)
    .where(where)
    .orderBy(desc(users.createdAt))
    .limit(USERS_PAGE_SIZE + 1)
    .offset(page * USERS_PAGE_SIZE);
  const hasMore = rows.length > USERS_PAGE_SIZE;
  const pageRows = rows.slice(0, USERS_PAGE_SIZE);
  const ids = pageRows.map((r) => r.id);
  const roles = ids.length
    ? await withUser(adminId, (tx) =>
        tx
          .select({
            id: roleAssignments.id,
            userId: roleAssignments.userId,
            role: roleAssignments.role,
            schoolName: schools.name,
            classGrade: classes.grade,
            classLetter: classes.letter,
          })
          .from(roleAssignments)
          .leftJoin(schools, eq(schools.id, roleAssignments.schoolId))
          .leftJoin(classes, eq(classes.id, roleAssignments.classId))
          .where(inArray(roleAssignments.userId, ids)),
      )
    : [];
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(users).where(where);
  return {
    users: pageRows.map((u) => ({ ...u, roles: roles.filter((r) => r.userId === u.id) })),
    hasMore,
    total,
  };
}

export async function listAuditForAdmin(adminId: string, limit = 30) {
  return withUser(adminId, (tx) =>
    tx
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        targetType: auditLogs.targetType,
        targetId: auditLogs.targetId,
        metadata: auditLogs.metadata,
        createdAt: auditLogs.createdAt,
        actorEmail: users.email,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit),
  );
}
