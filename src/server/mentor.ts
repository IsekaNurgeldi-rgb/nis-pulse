import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, ne, sql } from "drizzle-orm";
import { withUser, type Tx } from "@/db";
import { assessments, kbChunks, personalAssessments, prepTopics, studyPlanItems, studyPlans, subjects, topicMastery, userSettings } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";
import { addDays } from "@/lib/dates";
import { masteryScore, nextReviewOn, topicKey } from "@/lib/mentor/mastery";
import { buildPlan, type PlanTopic } from "@/lib/mentor/planner";
import type { AssessmentView } from "./schedule";
import { targetOf } from "./prepare";

export type PlanItemView = typeof studyPlanItems.$inferSelect;

export async function getMentorSettings(userId: string) {
  const [s] = await withUser(userId, (tx) => tx.select({ personalization: userSettings.mentorPersonalization, minutes: userSettings.studyMinutesPerDay }).from(userSettings).where(eq(userSettings.userId, userId)));
  return { personalization: s?.personalization ?? true, minutes: s?.minutes ?? 60 };
}

function planWhere(userId: string, a: Pick<AssessmentView, "classAssessmentId" | "personalId">) {
  const t = targetOf(a);
  return and(eq(studyPlans.userId, userId), eq(studyPlans.status, "active"), t.assessmentId ? eq(studyPlans.assessmentId, t.assessmentId) : eq(studyPlans.personalAssessmentId, t.personalAssessmentId!));
}

/** Topics to plan: the student's own list, enriched with what the mentor knows about each. */
async function planTopics(tx: Tx, userId: string, a: AssessmentView, grade: number | null, personalization: boolean): Promise<{ topics: PlanTopic[]; fromProgramme: boolean }> {
  const t = targetOf(a);
  const own = await tx
    .select({ title: prepTopics.title, weak: prepTopics.weak, done: prepTopics.done })
    .from(prepTopics)
    .where(and(eq(prepTopics.userId, userId), t.assessmentId ? eq(prepTopics.assessmentId, t.assessmentId) : eq(prepTopics.personalAssessmentId, t.personalAssessmentId!)));
  let titles = own.map((o) => ({ title: o.title, weak: o.weak && !o.done }));
  let fromProgramme = false;
  if (titles.length === 0 && grade) {
    // No own topics: use the programme topics of this subject/grade/quarter from the knowledge base (if an admin added them).
    const kb = await tx
      .select({ title: kbChunks.title })
      .from(kbChunks)
      .where(and(eq(kbChunks.subjectId, a.subjectId), eq(kbChunks.grade, grade), inArray(kbChunks.kind, ["topic", "objective"]), a.quarter ? eq(kbChunks.quarter, a.quarter) : undefined))
      .limit(8);
    titles = kb.map((k) => ({ title: k.title, weak: false }));
    fromProgramme = titles.length > 0;
  }
  if (titles.length === 0 && a.title) titles = [{ title: a.title, weak: false }];
  const mastery = personalization
    ? await tx.select().from(topicMastery).where(and(eq(topicMastery.userId, userId), eq(topicMastery.subjectId, a.subjectId)))
    : [];
  const byKey = new Map(mastery.map((m) => [topicKey(m.topic), m]));
  return { topics: titles.map((x) => ({ title: x.title, weak: x.weak, mastery: byKey.has(topicKey(x.title)) ? masteryScore(byKey.get(topicKey(x.title))!) : null })), fromProgramme };
}

/**
 * Creates or rebuilds the active plan. Finished, skipped and declined items stay;
 * only future "planned" items are replaced, so a re-plan never loses progress.
 */
export async function generatePlan(userId: string, a: AssessmentView, opts: { today: string; grade: number | null; dailyMinutes?: number }) {
  const settings = await getMentorSettings(userId);
  return withUser(userId, async (tx) => {
    const minutes = Math.min(240, Math.max(10, opts.dailyMinutes ?? settings.minutes));
    const { topics, fromProgramme } = await planTopics(tx, userId, a, opts.grade, settings.personalization);
    let [plan] = await tx.select().from(studyPlans).where(planWhere(userId, a));
    const declined = plan
      ? (await tx.select({ topic: studyPlanItems.topic }).from(studyPlanItems).where(and(eq(studyPlanItems.planId, plan.id), eq(studyPlanItems.status, "declined")))).map((d) => topicKey(d.topic))
      : [];
    const result = buildPlan({ today: opts.today, assessmentDate: a.date, dailyMinutes: minutes, topics: topics.filter((x) => !declined.includes(topicKey(x.title))) });
    if (result.needsTopics) return { ok: false as const, error: "no_topics" as const };
    if (!plan) {
      [plan] = await tx.insert(studyPlans).values({ userId, ...targetOf(a), subjectId: a.subjectId, targetDate: a.date, dailyMinutes: minutes }).returning();
    } else {
      await tx.update(studyPlans).set({ targetDate: a.date, dailyMinutes: minutes, updatedAt: new Date() }).where(eq(studyPlans.id, plan.id));
      await tx.delete(studyPlanItems).where(and(eq(studyPlanItems.planId, plan.id), eq(studyPlanItems.status, "planned"), gte(studyPlanItems.day, opts.today)));
    }
    // Topics already finished today are not planned again for today.
    const doneToday = await tx.select({ topic: studyPlanItems.topic, format: studyPlanItems.format }).from(studyPlanItems).where(and(eq(studyPlanItems.planId, plan.id), eq(studyPlanItems.day, opts.today), ne(studyPlanItems.status, "planned")));
    const items = result.items.filter((i) => !(i.day === opts.today && doneToday.some((d) => topicKey(d.topic) === topicKey(i.topic) && d.format === i.format)));
    if (items.length) await tx.insert(studyPlanItems).values(items.map((i) => ({ ...i, planId: plan.id, userId })));
    return { ok: true as const, planId: plan.id, fromProgramme, dropped: result.dropped };
  });
}

/** The active plan for an assessment; rebuilt automatically when the assessment date moved. */
export async function getPlan(userId: string, a: AssessmentView, opts: { today: string; grade: number | null }) {
  const read = () =>
    withUser(userId, async (tx) => {
      const [plan] = await tx.select().from(studyPlans).where(planWhere(userId, a));
      if (!plan) return null;
      const items = await tx.select().from(studyPlanItems).where(eq(studyPlanItems.planId, plan.id)).orderBy(asc(studyPlanItems.day), asc(studyPlanItems.sortOrder));
      return { plan, items };
    });
  const current = await read();
  if (current && current.plan.targetDate !== a.date && a.date >= opts.today) {
    await generatePlan(userId, a, { today: opts.today, grade: opts.grade, dailyMinutes: current.plan.dailyMinutes });
    return { ...(await read())!, moved: true };
  }
  return current ? { ...current, moved: false } : null;
}

/** Today's plan items across all active plans, with the assessment they prepare for. */
export async function getTodayItems(userId: string, today: string, locale: string) {
  const rows = await withUser(userId, (tx) =>
    tx
      .select({
        item: studyPlanItems,
        subjectName: subjects.name,
        classKind: assessments.kind,
        ownKind: personalAssessments.kind,
        targetDate: studyPlans.targetDate,
        assessmentId: studyPlans.assessmentId,
        personalAssessmentId: studyPlans.personalAssessmentId,
      })
      .from(studyPlanItems)
      .innerJoin(studyPlans, eq(studyPlans.id, studyPlanItems.planId))
      .innerJoin(subjects, eq(subjects.id, studyPlans.subjectId))
      .leftJoin(assessments, eq(assessments.id, studyPlans.assessmentId))
      .leftJoin(personalAssessments, eq(personalAssessments.id, studyPlans.personalAssessmentId))
      .where(and(eq(studyPlanItems.userId, userId), eq(studyPlanItems.day, today), eq(studyPlans.status, "active"), eq(studyPlanItems.status, "planned")))
      .orderBy(asc(studyPlans.targetDate), asc(studyPlanItems.sortOrder)),
  );
  return rows.map((r) => ({
    ...r.item,
    subject: pickLocalized(r.subjectName, locale),
    kind: (r.classKind ?? r.ownKind ?? "sor") as "sor" | "soch",
    targetDate: r.targetDate,
    assessmentKey: (r.assessmentId ?? r.personalAssessmentId)!,
  }));
}

/** Keys of assessments that have an active plan. */
export async function getPlannedKeys(userId: string) {
  const rows = await withUser(userId, (tx) => tx.select({ a: studyPlans.assessmentId, p: studyPlans.personalAssessmentId }).from(studyPlans).where(and(eq(studyPlans.userId, userId), eq(studyPlans.status, "active"))));
  return new Set(rows.map((r) => (r.a ?? r.p)!));
}

export async function getMastery(userId: string, locale: string, subjectId?: string) {
  const rows = await withUser(userId, (tx) =>
    tx
      .select({ m: topicMastery, subjectName: subjects.name })
      .from(topicMastery)
      .innerJoin(subjects, eq(subjects.id, topicMastery.subjectId))
      .where(and(eq(topicMastery.userId, userId), subjectId ? eq(topicMastery.subjectId, subjectId) : undefined))
      .orderBy(desc(topicMastery.updatedAt))
      .limit(200),
  );
  return rows.map(({ m, subjectName }) => ({ ...m, subject: pickLocalized(subjectName, locale), score: masteryScore(m) }));
}

async function upsertMastery(tx: Tx, userId: string, subjectId: string, topic: string, today: string, change: { correct?: number; total?: number; selfRating?: number }) {
  const t = topic.trim().replace(/\s+/g, " ").slice(0, 200);
  if (!t) return;
  const [existing] = await tx.select().from(topicMastery).where(and(eq(topicMastery.userId, userId), eq(topicMastery.subjectId, subjectId), sql`lower(${topicMastery.topic}) = ${t.toLowerCase()}`));
  const next = {
    practiceCorrect: (existing?.practiceCorrect ?? 0) + (change.correct ?? 0),
    practiceTotal: (existing?.practiceTotal ?? 0) + (change.total ?? 0),
    selfRating: change.selfRating ?? existing?.selfRating ?? null,
  };
  const values = { ...next, lastReviewedAt: new Date(), nextReviewOn: nextReviewOn(today, masteryScore(next)), updatedAt: new Date() };
  if (existing) await tx.update(topicMastery).set(values).where(eq(topicMastery.id, existing.id));
  else await tx.insert(topicMastery).values({ userId, subjectId, topic: t, ...values });
}

/** Adds practice results per topic and schedules the next review. */
export async function recordPractice(tx: Tx, userId: string, subjectId: string, today: string, perTopic: { topic: string; correct: number; total: number }[]) {
  for (const p of perTopic.filter((x) => x.total > 0).slice(0, 20)) await upsertMastery(tx, userId, subjectId, p.topic, today, { correct: p.correct, total: p.total });
}

/** The student's own "how well do I understand this" (after a focus session or by hand). */
export async function recordSelfRating(tx: Tx, userId: string, subjectId: string, topic: string, rating: number, today: string) {
  await upsertMastery(tx, userId, subjectId, topic, today, { selfRating: rating });
}

/** Mastery rows due for review (spaced repetition), for recommendations. */
export async function getDueReviews(userId: string, today: string) {
  return withUser(userId, (tx) => tx.select({ id: topicMastery.id }).from(topicMastery).where(and(eq(topicMastery.userId, userId), isNotNull(topicMastery.nextReviewOn), lte(topicMastery.nextReviewOn, today))).limit(20));
}

export const PLAN_HORIZON_DAYS = 60;
export const historyFrom = (today: string) => addDays(today, -120);
