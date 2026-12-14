"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { gradeEntries, gradeTargets } from "@/db/schema";
import { academicYearStart } from "@/lib/academic-year";
import { getSession } from "@/server/session";
import { gradeInputSchema, type GradeInput } from "./schema";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

async function uid() {
  return (await getSession())?.user.id ?? null;
}

export async function addGrade(input: GradeInput): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = gradeInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.some((i) => i.message === "score_above_max") ? "score_above_max" : "invalid" };
  const v = parsed.data;
  const [row] = await withUser(userId, (tx) =>
    tx.insert(gradeEntries).values({
      userId,
      subjectId: v.subjectId,
      // A dated grade belongs to the school year of its date (e.g. a May СОЧ entered in June).
      academicYear: v.date ? academicYearStart(new Date(`${v.date}T12:00:00Z`), "UTC") : academicYearStart(new Date()),
      quarter: v.quarter,
      kind: v.kind,
      score: v.score,
      maxScore: v.maxScore,
      title: v.title || null,
      date: v.date ?? null,
    }).returning({ id: gradeEntries.id }),
  );
  revalidatePath("/grades");
  return { ok: true, id: row.id };
}

/** Edits one of the student's own entries (RLS: only their rows match). */
export async function updateGrade(id: string, input: GradeInput): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = gradeInputSchema.safeParse(input);
  if (!z.uuid().safeParse(id).success || !parsed.success) {
    return { ok: false, error: parsed.success ? "invalid" : parsed.error.issues.some((i) => i.message === "score_above_max") ? "score_above_max" : "invalid" };
  }
  const v = parsed.data;
  const rows = await withUser(userId, (tx) =>
    tx
      .update(gradeEntries)
      .set({ subjectId: v.subjectId, quarter: v.quarter, kind: v.kind, score: v.score, maxScore: v.maxScore, title: v.title || null, date: v.date ?? null, updatedAt: new Date() })
      .where(eq(gradeEntries.id, id))
      .returning({ id: gradeEntries.id }),
  );
  if (rows.length === 0) return { ok: false, error: "invalid" };
  revalidatePath("/grades");
  return { ok: true };
}

export async function deleteGrade(id: string): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => tx.delete(gradeEntries).where(eq(gradeEntries.id, id)));
  revalidatePath("/grades");
  return { ok: true };
}

export async function setTarget(subjectId: string, target: number | null): Promise<ActionResult> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  if (!z.uuid().safeParse(subjectId).success || (target !== null && ![2, 3, 4, 5].includes(target))) return { ok: false, error: "invalid" };
  const academicYear = academicYearStart(new Date());
  await withUser(userId, async (tx) => {
    if (target === null) {
      await tx.delete(gradeTargets).where(and(eq(gradeTargets.subjectId, subjectId), eq(gradeTargets.academicYear, academicYear)));
    } else {
      await tx
        .insert(gradeTargets)
        .values({ userId, subjectId, academicYear, target })
        .onConflictDoUpdate({ target: [gradeTargets.userId, gradeTargets.subjectId, gradeTargets.academicYear], set: { target, updatedAt: new Date() } });
    }
  });
  revalidatePath("/grades");
  return { ok: true };
}
