"use server";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { connectSchoolSources, connectSettings, gradeEntries } from "@/db/schema";
import { gradeInputSchema } from "@/features/grades/schema";
import { academicYearStart } from "@/lib/academic-year";
import { CONNECT_OUTCOMES, CONNECT_PROVIDER_IDS } from "@/lib/connect/providers";
import { audit } from "@/server/audit";
import { realDataFlag, senimConfig } from "@/server/connect";
import { getSession, getViewer } from "@/server/session";

type Result = { ok: true; saved?: number; skipped?: number } | { ok: false; error: string };

/**
 * Anonymous usage counter. Receives only a provider id and an outcome code:
 * never grades, names, school ids or errors with payloads.
 */
export async function recordConnectEvent(provider: string, outcome: string): Promise<void> {
  const userId = (await getSession())?.user.id;
  if (!userId) return;
  if (!(CONNECT_PROVIDER_IDS as readonly string[]).includes(provider) || !(CONNECT_OUTCOMES as readonly string[]).includes(outcome)) return;
  await withUser(userId, (tx) => tx.execute(sql`select app.connect_bump(${provider}, ${outcome})`)).catch(() => undefined);
}

const rowSchema = z.object({
  subjectId: z.uuid(),
  kind: z.enum(["sor", "soch"]),
  score: z.number(),
  maxScore: z.number(),
  date: z.iso.date().nullable(),
  title: z.string().max(200).nullable(),
  quarter: z.number().int().min(1).max(4),
});

/**
 * Explicit, confirmed copy of selected Mode B results into the student's manual grades.
 * After this they are ordinary stored grades. Exact duplicates already in Mode A are skipped.
 */
export async function saveConnectAsManual(rows: z.input<typeof rowSchema>[], confirmed: boolean): Promise<Result> {
  const viewer = await getViewer();
  if (!viewer?.profile) return { ok: false, error: "unauthorized" };
  if (confirmed !== true) return { ok: false, error: "not_confirmed" };
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 60) return { ok: false, error: "invalid" };
  const values: (z.output<typeof gradeInputSchema> & { quarter: number })[] = [];
  for (const r of rows) {
    const base = rowSchema.safeParse(r);
    if (!base.success) return { ok: false, error: "invalid" };
    const v = gradeInputSchema.safeParse({ ...base.data, title: base.data.title ?? "" });
    if (!v.success) return { ok: false, error: "invalid" };
    values.push(v.data);
  }
  const userId = viewer.user.id;
  const academicYear = academicYearStart(new Date(), viewer.profile.cityTimezone ?? "Asia/Almaty");
  const { saved, skipped } = await withUser(userId, async (tx) => {
    const existing = await tx
      .select({ subjectId: gradeEntries.subjectId, quarter: gradeEntries.quarter, kind: gradeEntries.kind, score: gradeEntries.score, maxScore: gradeEntries.maxScore, date: gradeEntries.date })
      .from(gradeEntries)
      .where(and(eq(gradeEntries.userId, userId), eq(gradeEntries.academicYear, academicYear)));
    const fresh = values.filter(
      (v) => !existing.some((m) => m.subjectId === v.subjectId && m.quarter === v.quarter && m.kind === v.kind && m.score === v.score && m.maxScore === v.maxScore && (m.date === null || !v.date || m.date === v.date)),
    );
    if (fresh.length)
      await tx.insert(gradeEntries).values(fresh.map((v) => ({ userId, subjectId: v.subjectId, academicYear, quarter: v.quarter, kind: v.kind, score: v.score, maxScore: v.maxScore, title: v.title || null, date: v.date ?? null })));
    return { saved: fresh.length, skipped: values.length - fresh.length };
  });
  revalidatePath("/grades");
  return { ok: true, saved, skipped };
}

/* ───────────── Platform admin ───────────── */

async function adminId() {
  const v = await getViewer();
  return v?.isPlatformAdmin ? v.user.id : null;
}

const settingsSchema = z.object({
  enabled: z.boolean(),
  demoEnabled: z.boolean(),
  importEnabled: z.boolean(),
  officialEnabled: z.boolean(),
  senimEnabled: z.boolean(),
  pauseNote: z.string().trim().max(300).nullable(),
});

export async function updateConnectSettings(input: z.input<typeof settingsSchema>): Promise<Result> {
  const userId = await adminId();
  if (!userId) return { ok: false, error: "forbidden" };
  const p = settingsSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  // Real school sources: the official one has no adapter; Senim only once Senim gave us endpoints
  // and the deploy flag allows real data. Checked here, not only in the UI.
  if (p.data.officialEnabled) return { ok: false, error: "no_permission" };
  if (p.data.senimEnabled && !(senimConfig() && realDataFlag())) return { ok: false, error: "no_permission" };
  await withUser(userId, async (tx) => {
    await tx.update(connectSettings).set({ ...p.data, pauseNote: p.data.pauseNote || null, updatedBy: userId, updatedAt: new Date() }).where(eq(connectSettings.id, 1));
    await audit(tx, userId, "connect.settings", { type: "connect", id: "settings" }, { ...p.data });
  });
  revalidatePath("/admin/connect");
  revalidatePath("/grades");
  return { ok: true };
}

const schoolSchema = z.object({
  schoolId: z.uuid(),
  source: z.enum(["none", "official_nis", "senim"]),
  status: z.enum(["not_verified", "awaiting_permission", "disabled"]),
  note: z.string().trim().max(300).nullable(),
});

export async function updateSchoolSource(input: z.input<typeof schoolSchema>): Promise<Result> {
  const userId = await adminId();
  if (!userId) return { ok: false, error: "forbidden" };
  const p = schoolSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const v = { ...p.data, note: p.data.note || null, updatedBy: userId, updatedAt: new Date() };
  await withUser(userId, async (tx) => {
    await tx.insert(connectSchoolSources).values(v).onConflictDoUpdate({ target: connectSchoolSources.schoolId, set: v });
    await audit(tx, userId, "connect.school", { type: "school", id: v.schoolId }, { source: v.source, status: v.status });
  });
  revalidatePath("/admin/connect");
  return { ok: true };
}
