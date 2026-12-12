"use server";
import { and, asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, withUser } from "@/db";
import { classes, roleAssignments, users } from "@/db/schema";
import { academicYearStart } from "@/lib/academic-year";
import { audit } from "@/server/audit";
import { getViewer } from "@/server/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function platformAdminId() {
  const viewer = await getViewer();
  return viewer?.isPlatformAdmin ? viewer.user.id : null;
}

const grantSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("platform_admin"), email: z.email() }),
  z.object({ role: z.literal("school_admin"), email: z.email(), schoolId: z.uuid() }),
  z.object({ role: z.literal("class_editor"), email: z.email(), classId: z.uuid() }),
]);

export async function grantRole(input: z.input<typeof grantSchema>): Promise<ActionResult> {
  const adminId = await platformAdminId();
  if (!adminId) return { ok: false, error: "forbidden" };
  const parsed = grantSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  const [target] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${v.email.toLowerCase()}`);
  if (!target) return { ok: false, error: "user_not_found" };
  return withUser(adminId, async (tx) => {
    const inserted = await tx
      .insert(roleAssignments)
      .values({
        userId: target.id,
        role: v.role,
        schoolId: v.role === "school_admin" ? v.schoolId : null,
        classId: v.role === "class_editor" ? v.classId : null,
        grantedBy: adminId,
      })
      .onConflictDoNothing()
      .returning({ id: roleAssignments.id });
    if (inserted.length === 0) return { ok: false as const, error: "already_granted" };
    await audit(tx, adminId, "role.grant", { type: "user", id: target.id }, {
      role: v.role,
      schoolId: v.role === "school_admin" ? v.schoolId : undefined,
      classId: v.role === "class_editor" ? v.classId : undefined,
    });
    revalidatePath("/admin");
    return { ok: true as const };
  });
}

export async function revokeRole(assignmentId: string): Promise<ActionResult> {
  const adminId = await platformAdminId();
  if (!adminId) return { ok: false, error: "forbidden" };
  if (!z.uuid().safeParse(assignmentId).success) return { ok: false, error: "invalid" };
  return withUser<ActionResult>(adminId, async (tx) => {
    const [row] = await tx.delete(roleAssignments).where(eq(roleAssignments.id, assignmentId)).returning();
    if (!row) return { ok: false as const, error: "not_found" };
    if (row.role === "platform_admin" && row.userId === adminId) {
      // Refuse to remove your own platform access: rolls back the delete.
      throw new Error("self_revoke");
    }
    await audit(tx, adminId, "role.revoke", { type: "user", id: row.userId }, { role: row.role });
    revalidatePath("/admin");
    return { ok: true as const };
  }).catch((e: Error): ActionResult => {
    if (e.message === "self_revoke") return { ok: false, error: "self_revoke" };
    throw e;
  });
}

/** Classes of a school in the current academic year, for the class editor picker. */
export async function listSchoolClasses(schoolId: string) {
  if (!(await platformAdminId())) return [];
  if (!z.uuid().safeParse(schoolId).success) return [];
  return db
    .select({ id: classes.id, grade: classes.grade, letter: classes.letter, status: classes.status })
    .from(classes)
    .where(and(eq(classes.schoolId, schoolId), eq(classes.academicYear, academicYearStart(new Date()))))
    .orderBy(asc(classes.grade), asc(classes.letter));
}
