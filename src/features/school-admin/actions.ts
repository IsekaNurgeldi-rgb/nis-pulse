"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { assessments, classes, importIssues, lessons, scheduleSources } from "@/db/schema";
import { googleSheetCsvUrl } from "@/lib/import/schedule-import";
import { audit } from "@/server/audit";
import { runImport, type ImportOutcome } from "@/server/import/run-import";
import { MAX_SOURCE_BYTES } from "@/server/import/fetch-source";
import { getSession } from "@/server/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function uid() {
  return (await getSession())?.user.id ?? null;
}
const page = (schoolId: string) => revalidatePath(`/admin/school/${schoolId}`);

const sourceSchema = z.object({
  schoolId: z.uuid(),
  title: z.string().trim().min(1).max(120),
  kind: z.enum(["lessons", "assessments"]),
  format: z.enum(["csv", "google_sheets"]),
  url: z.string().trim().max(1000).optional().default(""),
});

export async function addSource(input: z.input<typeof sourceSchema>): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const p = sourceSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const v = p.data;
  if (v.url) {
    if (v.format === "google_sheets" && !googleSheetCsvUrl(v.url)) return { ok: false, error: "bad_url" };
    if (v.format === "csv" && !/^https:\/\//.test(v.url)) return { ok: false, error: "bad_url" };
  }
  try {
    await withUser(userId, async (tx) => {
      const [row] = await tx
        .insert(scheduleSources)
        .values({ schoolId: v.schoolId, title: v.title, kind: v.kind, format: v.format, url: v.url || null, createdBy: userId })
        .returning({ id: scheduleSources.id });
      await audit(tx, userId, "source.create", { type: "schedule_source", id: row.id }, { kind: v.kind, format: v.format });
    });
  } catch {
    return { ok: false, error: "forbidden" };
  }
  page(v.schoolId);
  return { ok: true };
}

export async function deleteSource(sourceId: string, schoolId: string): Promise<ActionResult> {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(sourceId).success) return { ok: false, error: "invalid" };
  const n = await withUser(userId, async (tx) => {
    const rows = await tx.delete(scheduleSources).where(eq(scheduleSources.id, sourceId)).returning({ id: scheduleSources.id });
    if (rows.length) await audit(tx, userId, "source.delete", { type: "schedule_source", id: sourceId });
    return rows.length;
  });
  page(schoolId);
  return n ? { ok: true } : { ok: false, error: "forbidden" };
}

export async function syncSource(sourceId: string, schoolId: string): Promise<ImportOutcome | { status: "forbidden" }> {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(sourceId).success) return { status: "forbidden" };
  const res = await runImport({ sourceId, actorId: userId, trigger: "manual" });
  page(schoolId);
  return res;
}

export async function uploadSourceFile(sourceId: string, schoolId: string, text: string): Promise<ImportOutcome | { status: "forbidden" }> {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(sourceId).success) return { status: "forbidden" };
  if (text.length > MAX_SOURCE_BYTES) return { status: "failed", published: 0, review: 0, error: "too_large" };
  const res = await runImport({ sourceId, actorId: userId, trigger: "upload", uploadedText: text });
  page(schoolId);
  return res;
}

export async function setIssueStatus(issueId: string, schoolId: string, status: "resolved" | "dismissed"): Promise<ActionResult> {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(issueId).success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => tx.update(importIssues).set({ status }).where(eq(importIssues.id, issueId)));
  page(schoolId);
  return { ok: true };
}

export async function setClassStatus(classId: string, schoolId: string, status: "verified" | "archived"): Promise<ActionResult> {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(classId).success) return { ok: false, error: "invalid" };
  const n = await withUser(userId, async (tx) => {
    const rows = await tx.update(classes).set({ status }).where(eq(classes.id, classId)).returning({ id: classes.id });
    if (rows.length) await audit(tx, userId, `class.${status}`, { type: "class", id: classId });
    return rows.length;
  });
  page(schoolId);
  return n ? { ok: true } : { ok: false, error: "forbidden" };
}

const time = z.string().regex(/^\d{2}:\d{2}$/);
const lessonSchema = z
  .object({
    classId: z.uuid(),
    subjectId: z.uuid(),
    weekday: z.coerce.number().int().min(1).max(7),
    period: z.coerce.number().int().min(0).max(15),
    startsAt: time,
    endsAt: time,
    room: z.string().trim().max(30).optional().default(""),
  })
  .refine((v) => v.endsAt > v.startsAt, { path: ["endsAt"] });

export async function addLesson(schoolId: string, input: z.input<typeof lessonSchema>): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const p = lessonSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  try {
    await withUser(userId, async (tx) => {
      const [row] = await tx.insert(lessons).values({ ...p.data, room: p.data.room || null, createdBy: userId }).returning({ id: lessons.id });
      await audit(tx, userId, "lesson.create", { type: "lesson", id: row.id });
    });
  } catch {
    return { ok: false, error: "forbidden" };
  }
  page(schoolId);
  return { ok: true };
}

const assessmentSchema = z.object({
  classId: z.uuid(),
  subjectId: z.uuid(),
  kind: z.enum(["sor", "soch"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startsAt: z.union([time, z.literal("")]).optional().default(""),
  quarter: z.union([z.coerce.number().int().min(1).max(4), z.literal("")]).optional().default(""),
  title: z.string().trim().max(200).optional().default(""),
  room: z.string().trim().max(30).optional().default(""),
});

export async function addAssessment(schoolId: string, input: z.input<typeof assessmentSchema>): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const p = assessmentSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const v = p.data;
  try {
    await withUser(userId, async (tx) => {
      const [row] = await tx
        .insert(assessments)
        .values({
          classId: v.classId,
          subjectId: v.subjectId,
          kind: v.kind,
          date: v.date,
          startsAt: v.startsAt || null,
          quarter: v.quarter === "" ? null : v.quarter,
          title: v.title || null,
          room: v.room || null,
          createdBy: userId,
        })
        .returning({ id: assessments.id });
      await audit(tx, userId, "assessment.create", { type: "assessment", id: row.id });
    });
  } catch {
    return { ok: false, error: "forbidden" };
  }
  page(schoolId);
  revalidatePath("/schedule");
  return { ok: true };
}

export async function removeScheduleItem(schoolId: string, kind: "lesson" | "assessment", id: string): Promise<ActionResult> {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const n = await withUser(userId, async (tx) => {
    const table = kind === "lesson" ? lessons : assessments;
    const rows = await tx
      .update(table)
      .set({ deletedAt: new Date() })
      .where(and(eq(table.id, id), isNull(table.deletedAt)))
      .returning({ id: table.id });
    if (rows.length) await audit(tx, userId, `${kind}.delete`, { type: kind, id });
    return rows.length;
  });
  page(schoolId);
  return n ? { ok: true } : { ok: false, error: "forbidden" };
}
