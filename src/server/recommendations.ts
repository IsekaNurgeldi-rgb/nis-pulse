import "server-only";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { withUser } from "@/db";
import { mentorCache } from "@/db/schema";
import type { UpcomingItem } from "@/features/mentor/upcoming-assessments";
import { recommend, type Recommendation } from "@/lib/mentor/recommend";
import { getMastery, getMentorSettings, getPlannedKeys, getTodayItems } from "./mentor";

/**
 * Home advice. Built from real records only; cached per student and reused
 * until the inputs change (new grade data, plan progress, a new day).
 */
export async function getRecommendations(userId: string, locale: string, today: string, upcoming: UpcomingItem[], tasksDueToday: number): Promise<{ items: Recommendation[]; personalization: boolean }> {
  const [settings, todayItems, planned] = await Promise.all([getMentorSettings(userId), getTodayItems(userId, today, locale), getPlannedKeys(userId)]);
  const mastery = settings.personalization ? await getMastery(userId, locale) : [];
  const input = {
    today,
    assessments: upcoming.filter((u) => u.date >= today).map((u) => ({ id: u.key, href: u.href, subject: u.subject, kind: u.kind, date: u.date, topicsCount: u.topics.length, hasPlan: planned.has(u.key) })),
    todayItems: todayItems.map((i) => ({ id: i.id, topic: i.topic, minutes: i.minutes, format: i.format, assessment: { subject: i.subject, kind: i.kind, date: i.targetDate } })),
    mastery: mastery.map((m) => ({ topic: m.topic, subject: m.subject, practiceCorrect: m.practiceCorrect, practiceTotal: m.practiceTotal, selfRating: m.selfRating, nextReviewOn: m.nextReviewOn, updatedAt: m.updatedAt.toISOString() })),
    tasksDueToday,
    personalization: settings.personalization,
  };
  const hash = createHash("sha256").update(JSON.stringify([locale, input])).digest("base64url");
  const cached = await withUser(userId, (tx) => tx.select().from(mentorCache).where(and(eq(mentorCache.userId, userId), eq(mentorCache.kind, "home"))));
  if (cached[0]?.inputsHash === hash) return { items: cached[0].payload as Recommendation[], personalization: settings.personalization };
  const items = recommend(input);
  await withUser(userId, (tx) =>
    tx.insert(mentorCache).values({ userId, kind: "home", inputsHash: hash, payload: items }).onConflictDoUpdate({ target: [mentorCache.userId, mentorCache.kind], set: { inputsHash: hash, payload: items, createdAt: new Date() } }),
  );
  return { items, personalization: settings.personalization };
}
