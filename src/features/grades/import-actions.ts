"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { withUser } from "@/db";
import { consents, gradeEntries, subjects } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";
import { academicYearStart } from "@/lib/academic-year";
import { localDate } from "@/lib/dates";
import { matchSubjectName, parseGradesText, type SubjectNames } from "@/lib/grades/parse";
import { parseDate } from "@/lib/import/normalize";
import { gradeVisionProvider, readGrades, type VisionInput } from "@/server/ai/grade-vision";
import { inputFromFile, inputFromUrl, MAX_FILE, MAX_TEXT } from "@/server/import/user-input";
import { currentQuarter } from "@/server/grades";
import { SourceFetchError } from "@/server/import/fetch-source";
import { getViewer } from "@/server/session";
import { gradeInputSchema } from "./schema";

export type PreviewRow = {
  subjectId: string | null;
  subjectText: string;
  kind: "sor" | "soch";
  score: number;
  maxScore: number | null;
  date: string | null;
  title: string | null;
  quarter: number;
  duplicate: boolean;
};

export type ExtractResult =
  | { ok: true; rows: PreviewRow[]; method: "ai" | "text"; note: string | null }
  | { ok: false; error: string; detail?: string };

/**
 * Reads grades from a screenshot, a file, a link or pasted text and returns a
 * preview. Nothing is saved here: the student confirms or edits first.
 */
export async function extractGrades(form: FormData): Promise<ExtractResult> {
  const viewer = await getViewer();
  if (!viewer?.profile) return { ok: false, error: "unauthorized" };
  const userId = viewer.user.id;
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const today = localDate(new Date(), tz);
  const fallbackQuarter = z.coerce.number().int().min(1).max(4).catch(currentQuarter(today)).parse(form.get("quarter"));

  let input: VisionInput | null = null;
  try {
    const file = form.get("file");
    const url = String(form.get("url") ?? "").trim();
    const text = String(form.get("text") ?? "").trim();
    if (file instanceof File && file.size > 0) {
      input = await inputFromFile(file);
      if (!input) return { ok: false, error: file.size > MAX_FILE ? "too_large" : "bad_file" };
    } else if (url) {
      if (!/^https:\/\//i.test(url)) return { ok: false, error: "https_only" };
      input = await inputFromUrl(url);
    } else if (text) {
      input = { type: "text", text: text.slice(0, MAX_TEXT) };
    } else return { ok: false, error: "empty" };
  } catch (e) {
    if (e instanceof SourceFetchError) return { ok: false, error: "fetch_failed", detail: e.message };
    throw e;
  }

  const locale = await getLocale();
  const [subjectRows, consent, existing] = await withUser(userId, async (tx) => [
    await tx.select({ id: subjects.id, code: subjects.code, name: subjects.name, aliases: subjects.aliases }).from(subjects),
    await tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, userId), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt))),
    await tx
      .select({ subjectId: gradeEntries.subjectId, kind: gradeEntries.kind, score: gradeEntries.score, maxScore: gradeEntries.maxScore, date: gradeEntries.date })
      .from(gradeEntries)
      .where(and(eq(gradeEntries.userId, userId), eq(gradeEntries.academicYear, academicYearStart(new Date(), tz)))),
  ] as const);
  const refs: SubjectNames[] = subjectRows.map((s) => ({ id: s.id, code: s.code, aliases: s.aliases, names: Object.values(s.name).filter(Boolean) as string[] }));
  const displayName = new Map(subjectRows.map((s) => [s.id, pickLocalized(s.name, locale)]));
  const isDuplicate = (r: Omit<PreviewRow, "duplicate">) =>
    existing.some((e) => e.subjectId === r.subjectId && e.kind === r.kind && e.score === r.score && e.maxScore === r.maxScore && (e.date ?? null) === r.date);
  const finish = (rows: Omit<PreviewRow, "duplicate">[], method: "ai" | "text", note: string | null): ExtractResult =>
    rows.length === 0 ? { ok: false, error: "nothing_found", detail: note ?? undefined } : { ok: true, method, note, rows: rows.map((r) => ({ ...r, duplicate: isDuplicate(r) })) };

  const textRows =
    input.type === "text"
      ? parseGradesText(input.text, refs).map((r) => ({ ...r, quarter: r.date ? currentQuarter(r.date) : fallbackQuarter }))
      : [];
  const provider = gradeVisionProvider();
  if (!provider || consent.length === 0) {
    if (input.type === "text") return finish(textRows, "text", null);
    return { ok: false, error: !provider ? "ai_not_configured" : "no_consent" };
  }

  const ai = await readGrades(input, [...displayName.values()], today);
  if (!ai.ok) {
    if (input.type === "text" && textRows.length > 0) return finish(textRows, "text", null);
    return { ok: false, error: `ai_${ai.error}` };
  }
  const byName = new Map(subjectRows.flatMap((s) => Object.values(s.name).map((n) => [String(n).toLowerCase(), s.id] as const)));
  const rows = ai.rows
    .filter((r) => Number.isFinite(r.score) && r.score >= 0 && (r.max_score === null || (r.max_score > 0 && r.score <= r.max_score)))
    .map((r) => {
      const date = r.date ? parseDate(r.date) : null;
      return {
        subjectId: (r.subject_match && byName.get(r.subject_match.toLowerCase())) || matchSubjectName(r.subject, refs),
        subjectText: r.subject.slice(0, 80),
        kind: r.kind,
        score: Math.round(r.score * 100) / 100,
        maxScore: r.max_score === null ? null : Math.round(r.max_score * 100) / 100,
        date: date && date <= today ? date : null,
        title: r.title?.slice(0, 200) || null,
        quarter: r.quarter && r.quarter >= 1 && r.quarter <= 4 ? r.quarter : date ? currentQuarter(date) : fallbackQuarter,
      };
    });
  return finish(rows, "ai", ai.note);
}

const importRowSchema = z.object({
  subjectId: z.uuid(),
  kind: z.enum(["sor", "soch"]),
  score: z.number(),
  maxScore: z.number(),
  date: z.iso.date().nullable(),
  title: z.string().nullable(),
  quarter: z.number(),
});

/** Saves the rows the student confirmed in the preview. */
export async function saveImportedGrades(rows: z.input<typeof importRowSchema>[]): Promise<{ ok: true; saved: number } | { ok: false; error: string }> {
  const viewer = await getViewer();
  if (!viewer?.profile) return { ok: false, error: "unauthorized" };
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 60) return { ok: false, error: "invalid" };
  const values: z.output<typeof gradeInputSchema>[] = [];
  for (const r of rows) {
    const base = importRowSchema.safeParse(r);
    if (!base.success) return { ok: false, error: "invalid" };
    const v = gradeInputSchema.safeParse({ ...base.data, title: base.data.title ?? "" });
    if (!v.success) return { ok: false, error: v.error.issues.some((i) => i.message === "score_above_max") ? "score_above_max" : "invalid" };
    values.push(v.data);
  }
  const userId = viewer.user.id;
  const academicYear = academicYearStart(new Date(), viewer.profile.cityTimezone ?? "Asia/Almaty");
  await withUser(userId, (tx) =>
    tx.insert(gradeEntries).values(
      values.map((v) => ({ userId, subjectId: v.subjectId, academicYear, quarter: v.quarter, kind: v.kind, score: v.score, maxScore: v.maxScore, title: v.title || null, date: v.date ?? null })),
    ),
  );
  revalidatePath("/grades");
  return { ok: true, saved: values.length };
}
