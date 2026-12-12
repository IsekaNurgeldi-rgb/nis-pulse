import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { withUser } from "@/db";
import { prepTopics, studyPlanItems, studyPlans } from "@/db/schema";
import type { UpcomingItem } from "@/features/mentor/upcoming-assessments";
import { addDays } from "@/lib/dates";
import { assessmentKey, getClassSchedule, prepareHref } from "./schedule";

/**
 * СОР/СОЧ for the countdown: from the student's schedule (class + own changes),
 * with their topics and preparation progress. One schedule read + two small queries.
 */
export function upcomingRange(today: string) {
  return { from: addDays(today, -60), to: addDays(today, 120) };
}

/** Pass `schedule` (read with upcomingRange) when the caller already needs it, to avoid a second read. */
export async function getUpcomingItems(
  userId: string,
  classId: string | null,
  locale: string,
  today: string,
  schedule?: ReturnType<typeof getClassSchedule>,
): Promise<UpcomingItem[]> {
  const [scheduleData, extra] = await Promise.all([
    schedule ?? getClassSchedule(userId, classId, locale, upcomingRange(today)),
    withUser(userId, async (tx) => ({
      topics: await tx.select({ a: prepTopics.assessmentId, p: prepTopics.personalAssessmentId, title: prepTopics.title, done: prepTopics.done }).from(prepTopics).where(eq(prepTopics.userId, userId)),
      items: await tx
        .select({ a: studyPlans.assessmentId, p: studyPlans.personalAssessmentId, status: studyPlanItems.status })
        .from(studyPlanItems)
        .innerJoin(studyPlans, eq(studyPlans.id, studyPlanItems.planId))
        .where(and(eq(studyPlans.userId, userId), eq(studyPlans.status, "active"), ne(studyPlanItems.status, "declined"))),
    })),
  ]);
  return scheduleData.assessments.map((a) => {
    const key = assessmentKey(a);
    const topics = extra.topics.filter((x) => (x.a ?? x.p) === key);
    const items = extra.items.filter((x) => (x.a ?? x.p) === key);
    const prep = items.length
      ? { done: items.filter((i) => i.status === "done").length, total: items.length }
      : topics.length
        ? { done: topics.filter((x) => x.done).length, total: topics.length }
        : null;
    return { key, href: prepareHref(a), subject: a.subject, kind: a.kind, title: a.title, date: a.date, startsAt: a.startsAt, topics: topics.map((x) => x.title).slice(0, 6), prep };
  });
}
