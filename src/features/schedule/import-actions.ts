"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { withUser } from "@/db";
import { consents, lessons, personalLessons, subjects, userProfiles } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";
import { matchSubjectName, type SubjectNames } from "@/lib/grades/parse";
import { parseTime } from "@/lib/import/normalize";
import { bellFor, dedupe, parseWeekText, type DraftLesson } from "@/lib/schedule/parse-week";
import { readSchedule } from "@/server/ai/schedule-vision";
import { visionProvider, type VisionInput } from "@/server/ai/vision";
import { SourceFetchError } from "@/server/import/fetch-source";
import { inputFromFile, inputFromUrl, MAX_FILE, MAX_TEXT } from "@/server/import/user-input";
import { getViewer } from "@/server/session";

export type WeekParseResult = { ok: true; lessons: DraftLesson[]; method: "ai" | "text"; note: string | null } | { ok: false; error: string; detail?: string };

/**
 * Reads a whole week from one screenshot, PDF, link or pasted text and returns
 * a draft. Nothing is saved until the student confirms.
 */
export async function parseWeek(form: FormData): Promise<WeekParseResult> {
  const viewer = await getViewer();
  if (!viewer?.profile) return { ok: false, error: "unauthorized" };
  const userId = viewer.user.id;
  let input: VisionInput | null;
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
    } else if (text) input = { type: "text", text: text.slice(0, MAX_TEXT) };
    else return { ok: false, error: "empty" };
  } catch (e) {
    if (e instanceof SourceFetchError) return { ok: false, error: "fetch_failed", detail: e.message };
    throw e;
  }

  const locale = await getLocale();
  const [subjectRows, consent] = await withUser(userId, async (tx) => [
    await tx.select({ id: subjects.id, code: subjects.code, name: subjects.name, aliases: subjects.aliases }).from(subjects),
    await tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, userId), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt))),
  ] as const);
  const refs: SubjectNames[] = subjectRows.map((s) => ({ id: s.id, code: s.code, aliases: s.aliases, names: Object.values(s.name).filter(Boolean) as string[] }));

  const textLessons = input.type === "text" ? parseWeekText(input.text, refs) : [];
  const done = (ls: DraftLesson[], method: "ai" | "text", note: string | null): WeekParseResult =>
    ls.length ? { ok: true, lessons: ls, method, note } : { ok: false, error: "nothing_found", detail: note ?? undefined };

  if (!visionProvider() || consent.length === 0) {
    if (input.type === "text") return done(textLessons, "text", null);
    return { ok: false, error: !visionProvider() ? "ai_not_configured" : "no_consent" };
  }
  // A clean table or list needs no AI; the AI handles screenshots and messy pages.
  if (input.type === "text" && textLessons.length >= 5 && textLessons.every((l) => l.subjectId)) return done(textLessons, "text", null);

  const ai = await readSchedule(input, subjectRows.map((s) => pickLocalized(s.name, locale)));
  if (!ai.ok) {
    if (textLessons.length) return done(textLessons, "text", null);
    return { ok: false, error: `ai_${ai.error}` };
  }
  const byName = new Map(subjectRows.flatMap((s) => Object.values(s.name).map((n) => [String(n).toLowerCase(), s.id] as const)));
  const counters = new Map<number, number>();
  const draft: DraftLesson[] = [];
  for (const l of [...ai.lessons].sort((a, b) => a.weekday - b.weekday || (a.period ?? 99) - (b.period ?? 99))) {
    if (l.weekday < 1 || l.weekday > 7 || !l.subject.trim()) continue;
    const period = l.period && l.period >= 0 && l.period <= 15 ? l.period : (counters.get(l.weekday) ?? 0) + 1;
    counters.set(l.weekday, period);
    const start = l.start ? parseTime(l.start) : null;
    const end = l.end ? parseTime(l.end) : null;
    const bell = bellFor(Math.max(1, period));
    draft.push({
      weekday: l.weekday,
      period,
      startsAt: start && end && end > start ? start : bell.start,
      endsAt: start && end && end > start ? end : bell.end,
      subjectId: (l.subject_match && byName.get(l.subject_match.toLowerCase())) || matchSubjectName(l.subject, refs),
      subjectText: l.subject.slice(0, 80),
      room: (l.room ?? "").slice(0, 40),
    });
  }
  return done(dedupe(draft), "ai", ai.note);
}

const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const rowSchema = z
  .object({
    weekday: z.number().int().min(1).max(7),
    period: z.number().int().min(0).max(15),
    startsAt: hm,
    endsAt: hm,
    subjectId: z.uuid(),
    room: z.string().trim().max(40),
  })
  .refine((v) => v.endsAt > v.startsAt);

/**
 * Saves a whole week as the student's own schedule. "replace": the week becomes
 * exactly this (class lessons in other slots are hidden for this student only).
 */
export async function saveWeek(rows: z.input<typeof rowSchema>[], mode: "replace" | "merge"): Promise<{ ok: true; saved: number } | { ok: false; error: string }> {
  const viewer = await getViewer();
  if (!viewer?.profile) return { ok: false, error: "unauthorized" };
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 100 || !["replace", "merge"].includes(mode)) return { ok: false, error: "invalid" };
  const parsed = z.array(rowSchema).safeParse(rows);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const userId = viewer.user.id;
  const week = new Map(parsed.data.map((r) => [`${r.weekday}:${r.period}`, r]));
  await withUser(userId, async (tx) => {
    if (mode === "replace") {
      await tx.delete(personalLessons).where(eq(personalLessons.userId, userId));
      const [profile] = await tx.select({ classId: userProfiles.classId }).from(userProfiles).where(eq(userProfiles.userId, userId));
      const classRows = profile?.classId
        ? await tx
            .select({ weekday: lessons.weekday, period: lessons.period, startsAt: lessons.startsAt, endsAt: lessons.endsAt })
            .from(lessons)
            .where(and(eq(lessons.classId, profile.classId), isNull(lessons.deletedAt), eq(lessons.status, "published")))
        : [];
      const hide = classRows.filter((c) => !week.has(`${c.weekday}:${c.period}`));
      if (hide.length) await tx.insert(personalLessons).values(hide.map((c) => ({ userId, ...c, hidden: true, subjectId: null })));
    }
    for (const r of week.values()) {
      const values = { subjectId: r.subjectId, startsAt: r.startsAt, endsAt: r.endsAt, room: r.room || null, hidden: false };
      await tx
        .insert(personalLessons)
        .values({ userId, weekday: r.weekday, period: r.period, ...values })
        .onConflictDoUpdate({ target: [personalLessons.userId, personalLessons.weekday, personalLessons.period], set: { ...values, updatedAt: new Date() } });
    }
  });
  for (const p of ["/schedule", "/home", "/diary", "/prepare", "/weekly", "/grades"]) revalidatePath(p);
  return { ok: true, saved: week.size };
}
