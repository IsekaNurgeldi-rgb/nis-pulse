import "server-only";
import { createHash } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { withUser, type Tx } from "@/db";
import {
  assessments,
  importIssues,
  importRuns,
  lessons,
  scheduleSources,
  scheduleVersions,
  subjects,
} from "@/db/schema";
import { academicYearStart } from "@/lib/academic-year";
import {
  googleSheetCsvUrl,
  ImportFormatError,
  MAX_ISSUE_SHARE,
  parseAssessmentsCsv,
  parseLessonsCsv,
  type ImportIssue,
} from "@/lib/import/schedule-import";
import { audit } from "@/server/audit";
import { fetchSourceText, SourceFetchError } from "./fetch-source";

export type ImportOutcome = {
  status: "success" | "needs_review" | "unchanged" | "failed";
  published: number;
  review: number;
  error?: string;
};

async function classIdFor(tx: Tx, schoolId: string, grade: number, letter: string, cache: Map<string, string>) {
  const key = `${grade}${letter}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const r = await tx.execute<{ id: string }>(
    sql`select app.ensure_class(${uuidv7()}::uuid, ${schoolId}::uuid, ${grade}::smallint, ${letter}, ${academicYearStart(new Date())}::smallint) as id`,
  );
  cache.set(key, r.rows[0].id);
  return r.rows[0].id;
}

/**
 * Runs one import for a source as `actorId` (a school admin; RLS enforces it).
 * The current schedule is only replaced when the file parses well enough; a
 * failed download or a broken file never removes the working schedule.
 */
export async function runImport(opts: {
  sourceId: string;
  actorId: string;
  trigger: "manual" | "upload" | "scheduled";
  uploadedText?: string;
}): Promise<ImportOutcome> {
  const { sourceId, actorId, trigger } = opts;
  const [source] = await withUser(actorId, (tx) => tx.select().from(scheduleSources).where(eq(scheduleSources.id, sourceId)));
  if (!source) return { status: "failed", published: 0, review: 0, error: "source_not_found" };

  const logFailure = (error: string) =>
    withUser(actorId, async (tx) => {
      await tx.insert(importRuns).values({ sourceId, status: "failed", trigger, error, startedBy: actorId });
      await tx.update(scheduleSources).set({ lastStatus: "failed" }).where(eq(scheduleSources.id, sourceId));
      return { status: "failed" as const, published: 0, review: 0, error };
    });

  let text: string;
  try {
    if (opts.uploadedText !== undefined) text = opts.uploadedText;
    else {
      if (!source.url) return logFailure("no_url");
      const url = source.format === "google_sheets" ? googleSheetCsvUrl(source.url) : source.url;
      if (!url) return logFailure("bad_url");
      text = await fetchSourceText(url);
    }
  } catch (e) {
    return logFailure(e instanceof SourceFetchError ? e.message : "network");
  }

  const hash = createHash("sha256").update(text).digest("hex");
  if (trigger !== "upload" && hash === source.lastContentHash) {
    return withUser(actorId, async (tx) => {
      await tx.insert(importRuns).values({ sourceId, status: "unchanged", trigger, contentHash: hash, startedBy: actorId });
      await tx.update(scheduleSources).set({ lastSyncedAt: new Date(), lastStatus: "unchanged" }).where(eq(scheduleSources.id, sourceId));
      return { status: "unchanged" as const, published: 0, review: 0 };
    });
  }

  return withUser(actorId, async (tx) => {
    const subjectRows = await tx.select({ id: subjects.id, code: subjects.code, aliases: subjects.aliases }).from(subjects);
    let parsed: { rows: unknown[]; issues: ImportIssue[]; total: number };
    try {
      parsed = source.kind === "lessons" ? parseLessonsCsv(text, subjectRows) : parseAssessmentsCsv(text, subjectRows);
    } catch (e) {
      const error = e instanceof ImportFormatError ? e.message : "parse_failed";
      await tx.insert(importRuns).values({ sourceId, status: "failed", trigger, error, contentHash: hash, startedBy: actorId });
      await tx.update(scheduleSources).set({ lastStatus: "failed" }).where(eq(scheduleSources.id, sourceId));
      return { status: "failed" as const, published: 0, review: 0, error };
    }

    const runId = uuidv7();
    const tooBroken = parsed.total === 0 || parsed.issues.length / parsed.total > MAX_ISSUE_SHARE;
    let published = 0;
    const snapshots: { classId: string; kind: "lessons" | "assessments"; snapshot: unknown[] }[] = [];

    if (!tooBroken) {
      const classCache = new Map<string, string>();
      if (source.kind === "lessons") {
        const rows = parsed.rows as ReturnType<typeof parseLessonsCsv>["rows"];
        const byClass = new Map<string, typeof rows>();
        for (const r of rows) {
          const cid = await classIdFor(tx, source.schoolId, r.grade, r.letter, classCache);
          byClass.set(cid, [...(byClass.get(cid) ?? []), r]);
        }
        for (const [classId, list] of byClass) {
          const current = await tx.select().from(lessons).where(and(eq(lessons.classId, classId), isNull(lessons.deletedAt)));
          snapshots.push({ classId, kind: "lessons", snapshot: current });
          await tx
            .update(lessons)
            .set({ deletedAt: new Date() })
            .where(and(eq(lessons.classId, classId), eq(lessons.sourceId, sourceId), isNull(lessons.deletedAt)));
          await tx.insert(lessons).values(
            list.map((r) => ({
              classId,
              subjectId: r.subjectId,
              weekday: r.weekday,
              period: r.period,
              startsAt: r.startsAt,
              endsAt: r.endsAt,
              room: r.room,
              sourceId,
              createdBy: actorId,
            })),
          );
          published += list.length;
        }
      } else {
        const rows = parsed.rows as ReturnType<typeof parseAssessmentsCsv>["rows"];
        const byClass = new Map<string, typeof rows>();
        for (const r of rows) {
          const cid = await classIdFor(tx, source.schoolId, r.grade, r.letter, classCache);
          byClass.set(cid, [...(byClass.get(cid) ?? []), r]);
        }
        for (const [classId, list] of byClass) {
          const current = await tx.select().from(assessments).where(and(eq(assessments.classId, classId), isNull(assessments.deletedAt)));
          snapshots.push({ classId, kind: "assessments", snapshot: current });
          await tx
            .update(assessments)
            .set({ deletedAt: new Date() })
            .where(and(eq(assessments.classId, classId), eq(assessments.sourceId, sourceId), isNull(assessments.deletedAt)));
          await tx.insert(assessments).values(
            list.map((r) => ({
              classId,
              subjectId: r.subjectId,
              kind: r.kind,
              date: r.date,
              startsAt: r.startsAt,
              quarter: r.quarter,
              title: r.title,
              room: r.room,
              sourceId,
              createdBy: actorId,
            })),
          );
          published += list.length;
        }
      }
    }

    const status = parsed.issues.length > 0 || tooBroken ? "needs_review" : "success";
    await tx.insert(importRuns).values({
      id: runId,
      sourceId,
      status,
      trigger,
      rowsTotal: parsed.total,
      rowsPublished: published,
      rowsReview: parsed.issues.length,
      error: tooBroken ? "too_many_issues" : null,
      contentHash: hash,
      startedBy: actorId,
    });
    if (snapshots.length > 0) await tx.insert(scheduleVersions).values(snapshots.map((v) => ({ ...v, runId })));
    if (parsed.issues.length > 0) {
      await tx.insert(importIssues).values(
        parsed.issues.slice(0, 500).map((i) => ({ runId, schoolId: source.schoolId, rowNumber: i.row, raw: i.raw, reason: i.reason })),
      );
    }
    await tx
      .update(scheduleSources)
      .set({ lastSyncedAt: new Date(), lastStatus: status, ...(tooBroken ? {} : { lastContentHash: hash }) })
      .where(eq(scheduleSources.id, sourceId));
    await audit(tx, actorId, "import.run", { type: "schedule_source", id: sourceId }, { status, published, review: parsed.issues.length, trigger });
    return { status, published, review: parsed.issues.length, ...(tooBroken ? { error: "too_many_issues" } : {}) } as ImportOutcome;
  });
}
