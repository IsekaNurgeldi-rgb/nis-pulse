"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { homework, homeworkStatus, personalTasks } from "@/db/schema";
import { audit } from "@/server/audit";
import { getSession, getViewer } from "@/server/session";
import { taskInputSchema, type TaskInput } from "./schema";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function uid() {
  return (await getSession())?.user.id ?? null;
}

export async function setHomeworkDone(homeworkId: string, done: boolean): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  if (!z.uuid().safeParse(homeworkId).success) return { ok: false, error: "invalid" };
  try {
    await withUser(userId, async (tx) => {
      if (done) await tx.insert(homeworkStatus).values({ homeworkId, userId }).onConflictDoNothing();
      else await tx.delete(homeworkStatus).where(and(eq(homeworkStatus.homeworkId, homeworkId), eq(homeworkStatus.userId, userId)));
    });
  } catch {
    // Homework deleted or not in the student's class.
    return { ok: false, error: "invalid" };
  }
  revalidatePath("/tasks");
  revalidatePath("/home");
  return { ok: true };
}

export async function createPersonalTask(input: TaskInput): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = taskInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  await withUser(userId, (tx) =>
    tx.insert(personalTasks).values({
      userId,
      title: v.title,
      description: v.description || null,
      subjectId: v.subjectId ?? null,
      dueDate: v.dueDate ?? null,
      links: v.links,
    }),
  );
  revalidatePath("/tasks");
  revalidatePath("/home");
  return { ok: true };
}

export async function setPersonalTaskDone(taskId: string, done: boolean): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  if (!z.uuid().safeParse(taskId).success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) =>
    tx.update(personalTasks).set({ doneAt: done ? new Date() : null }).where(eq(personalTasks.id, taskId)),
  );
  revalidatePath("/tasks");
  revalidatePath("/home");
  return { ok: true };
}

export async function deletePersonalTask(taskId: string): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  if (!z.uuid().safeParse(taskId).success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => tx.delete(personalTasks).where(eq(personalTasks.id, taskId)));
  revalidatePath("/tasks");
  revalidatePath("/home");
  return { ok: true };
}

/** Class homework: only class editors and school admins (RLS enforces it too). */
export async function createHomework(input: TaskInput): Promise<ActionResult> {
  const viewer = await getViewer();
  const classId = viewer?.profile?.classId;
  if (!viewer || !classId) return { ok: false, error: "unauthorized" };
  const parsed = taskInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  try {
    await withUser(viewer.user.id, async (tx) => {
      const [row] = await tx
        .insert(homework)
        .values({
          classId,
          title: v.title,
          description: v.description || null,
          subjectId: v.subjectId ?? null,
          dueDate: v.dueDate ?? null,
          links: v.links,
          createdBy: viewer.user.id,
        })
        .returning({ id: homework.id });
      await audit(tx, viewer.user.id, "homework.create", { type: "homework", id: row.id });
    });
  } catch {
    return { ok: false, error: "forbidden" };
  }
  revalidatePath("/tasks");
  revalidatePath("/home");
  return { ok: true };
}

export async function deleteHomework(homeworkId: string): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "unauthorized" };
  if (!z.uuid().safeParse(homeworkId).success) return { ok: false, error: "invalid" };
  const done = await withUser(viewer.user.id, async (tx) => {
    const rows = await tx
      .update(homework)
      .set({ deletedAt: new Date() })
      .where(and(eq(homework.id, homeworkId), isNull(homework.deletedAt)))
      .returning({ id: homework.id });
    if (rows.length) await audit(tx, viewer.user.id, "homework.delete", { type: "homework", id: homeworkId });
    return rows.length > 0;
  });
  if (!done) return { ok: false, error: "forbidden" };
  revalidatePath("/tasks");
  revalidatePath("/home");
  return { ok: true };
}

/** Edits the student's own task, or class homework for its editors (RLS enforces both). */
export async function updateTask(kind: "personal" | "class", taskId: string, input: TaskInput): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = taskInputSchema.safeParse(input);
  if (!z.uuid().safeParse(taskId).success || !parsed.success || !["personal", "class"].includes(kind)) return { ok: false, error: "invalid" };
  const v = parsed.data;
  const values = { title: v.title, description: v.description || null, subjectId: v.subjectId ?? null, dueDate: v.dueDate ?? null, links: v.links, updatedAt: new Date() };
  const ok = await withUser(userId, async (tx) => {
    if (kind === "personal") return (await tx.update(personalTasks).set(values).where(and(eq(personalTasks.id, taskId), eq(personalTasks.userId, userId))).returning({ id: personalTasks.id })).length > 0;
    const rows = await tx.update(homework).set(values).where(and(eq(homework.id, taskId), isNull(homework.deletedAt))).returning({ id: homework.id });
    if (rows.length) await audit(tx, userId, "homework.update", { type: "homework", id: taskId });
    return rows.length > 0;
  }).catch(() => false);
  if (!ok) return { ok: false, error: "forbidden" };
  revalidatePath("/tasks");
  revalidatePath("/home");
  return { ok: true };
}
