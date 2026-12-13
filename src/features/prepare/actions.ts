"use server";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { consents, materials, practiceAttempts, prepTopics, studyPlans } from "@/db/schema";
import { gradeAnswers } from "@/lib/practice/grade";
import { localDate } from "@/lib/dates";
import { generatePractice } from "@/server/ai/practice";
import { searchKnowledge } from "@/server/knowledge";
import { generatePlan, getMentorSettings, recordPractice } from "@/server/mentor";
import { getAssessment, targetOf } from "@/server/prepare";
import { getSession, getViewer } from "@/server/session";

type Result = { ok: true } | { ok: false; error: string };

async function uid() {
  return (await getSession())?.user.id ?? null;
}

export async function addTopic(assessmentId: string, title: string): Promise<Result> {
  const userId = await uid();
  const v = title.trim();
  if (!userId) return { ok: false, error: "unauthorized" };
  if (!z.uuid().safeParse(assessmentId).success || v.length < 1 || v.length > 200) return { ok: false, error: "invalid" };
  const a = await getAssessment(userId, assessmentId, await getLocale());
  if (!a) return { ok: false, error: "invalid" };
  const target = targetOf(a);
  await withUser(userId, async (tx) => {
    const where = target.assessmentId ? eq(prepTopics.assessmentId, target.assessmentId) : eq(prepTopics.personalAssessmentId, target.personalAssessmentId!);
    const [{ n }] = await tx.select({ n: count() }).from(prepTopics).where(and(eq(prepTopics.userId, userId), where));
    if (n < 30) await tx.insert(prepTopics).values({ userId, ...target, title: v });
  });
  revalidatePath(`/prepare/${assessmentId}`);
  return { ok: true };
}

export async function setTopicDone(id: string, done: boolean): Promise<Result> {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => tx.update(prepTopics).set({ done }).where(eq(prepTopics.id, id)));
  revalidatePath("/prepare", "layout");
  return { ok: true };
}

export async function deleteTopic(id: string): Promise<Result> {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => tx.delete(prepTopics).where(eq(prepTopics.id, id)));
  revalidatePath("/prepare", "layout");
  return { ok: true };
}

const materialSchema = z.object({
  scope: z.enum(["personal", "class"]),
  subjectId: z.uuid(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional().default(""),
  topic: z.string().trim().max(200).optional().default(""),
  type: z.enum(["video", "theory", "rules", "formulas", "notes", "practice", "test", "flashcards", "textbook", "mistakes"]),
  language: z.enum(["ru", "kk", "en"]),
  level: z.enum(["basic", "medium", "advanced"]).nullable().optional(),
  minutes: z.coerce.number().int().min(1).max(600).nullable().optional(),
  source: z.string().trim().max(200).optional().default(""),
  url: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(2000)]).optional().default(""),
});
export type MaterialInput = z.input<typeof materialSchema>;

export async function addMaterial(input: MaterialInput): Promise<Result> {
  const viewer = await getViewer();
  if (!viewer?.profile) return { ok: false, error: "unauthorized" };
  const parsed = materialSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  const userId = viewer.user.id;
  const classId = viewer.profile.classId;
  if (v.scope === "class" && !classId) return { ok: false, error: "forbidden" };
  try {
    await withUser(userId, (tx) =>
      tx.insert(materials).values({
        classId: v.scope === "class" ? classId : null,
        userId: v.scope === "personal" ? userId : null,
        createdBy: userId,
        subjectId: v.subjectId,
        title: v.title,
        description: v.description || null,
        topic: v.topic || null,
        type: v.type,
        language: v.language,
        level: v.level ?? null,
        minutes: v.minutes ?? null,
        source: v.source || null,
        url: v.url || null,
      }),
    );
  } catch {
    return { ok: false, error: "forbidden" };
  }
  revalidatePath("/prepare", "layout");
  return { ok: true };
}

export async function deleteMaterial(id: string): Promise<Result> {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => tx.delete(materials).where(eq(materials.id, id)));
  revalidatePath("/prepare", "layout");
  return { ok: true };
}

const DAILY_LIMIT = 15;

export async function startPractice(assessmentId: string, mode: "diagnostic" | "practice" | "mock"): Promise<{ ok: true; attemptId: string } | { ok: false; error: string }> {
  const viewer = await getViewer();
  if (!viewer?.profile) return { ok: false, error: "unauthorized" };
  if (!z.uuid().safeParse(assessmentId).success || !["diagnostic", "practice", "mock"].includes(mode)) return { ok: false, error: "invalid" };
  const userId = viewer.user.id;
  const locale = await getLocale();
  const assessment = await getAssessment(userId, assessmentId, locale);
  if (!assessment) return { ok: false, error: "invalid" };

  const pre = await withUser(userId, async (tx) => {
    const [consent] = await tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, userId), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt)));
    const [{ n }] = await tx.select({ n: count() }).from(practiceAttempts).where(and(eq(practiceAttempts.userId, userId), gt(practiceAttempts.createdAt, new Date(Date.now() - 86400_000))));
    const t = targetOf(assessment);
    const topics = await tx.select({ title: prepTopics.title, weak: prepTopics.weak }).from(prepTopics).where(and(eq(prepTopics.userId, userId), t.assessmentId ? eq(prepTopics.assessmentId, t.assessmentId) : eq(prepTopics.personalAssessmentId, t.personalAssessmentId!)));
    return { consent: Boolean(consent), n, topics };
  });
  if (!pre.consent) return { ok: false, error: "no_consent" };
  if (pre.n >= DAILY_LIMIT) return { ok: false, error: "too_many" };

  const topics = [...(assessment.title ? [assessment.title] : []), ...pre.topics.map((t) => t.title)];
  // Grounding from the knowledge base (programme, criteria, typical mistakes) when an admin has added it.
  const knowledge = await searchKnowledge(userId, { query: topics.join(" ") || assessment.subject, subjectId: assessment.subjectId, grade: viewer.profile.classGrade ?? null, quarter: assessment.quarter, limit: 6 });
  const gen = await generatePractice({
    knowledge,
    mode,
    subject: assessment.subject,
    grade: viewer.profile.classGrade ?? null,
    kind: assessment.kind,
    topics,
    weakTopics: pre.topics.filter((t) => t.weak).map((t) => t.title),
    locale,
  });
  if (!gen.ok) return { ok: false, error: gen.error };
  const [row] = await withUser(userId, (tx) =>
    tx.insert(practiceAttempts).values({ userId, ...targetOf(assessment), subjectId: assessment.subjectId, mode, questions: gen.questions }).returning({ id: practiceAttempts.id }),
  );
  revalidatePath(`/prepare/${assessmentId}`);
  return { ok: true, attemptId: row.id };
}

export async function submitPractice(attemptId: string, answers: (string | number | null)[]): Promise<Result> {
  const viewer = await getViewer();
  const userId = viewer?.user.id;
  if (!userId || !viewer.profile || !z.uuid().safeParse(attemptId).success) return { ok: false, error: "invalid" };
  const parsed = z.array(z.union([z.string().max(4000), z.number(), z.null()])).max(20).safeParse(answers);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const today = localDate(new Date(), viewer.profile.cityTimezone ?? "Asia/Almaty");
  const settings = await getMentorSettings(userId);
  const done = await withUser(userId, async (tx) => {
    const [a] = await tx.select().from(practiceAttempts).where(eq(practiceAttempts.id, attemptId));
    if (!a || a.finishedAt) return null;
    const graded = gradeAnswers(a.questions, parsed.data);
    await tx.update(practiceAttempts).set({ answers: parsed.data, correct: graded.correct, gradable: graded.gradable, finishedAt: new Date() }).where(eq(practiceAttempts.id, attemptId));
    const key = a.assessmentId ?? a.personalAssessmentId;
    if (key && a.mode !== "mock") {
      const targetWhere = a.assessmentId ? eq(prepTopics.assessmentId, a.assessmentId) : eq(prepTopics.personalAssessmentId, a.personalAssessmentId!);
      const existing = await tx.select().from(prepTopics).where(and(eq(prepTopics.userId, userId), targetWhere));
      for (const topic of graded.weakTopics.slice(0, 10)) {
        const match = existing.find((e) => e.title.trim().toLowerCase() === topic.trim().toLowerCase());
        if (match) await tx.update(prepTopics).set({ weak: true, done: false }).where(eq(prepTopics.id, match.id));
        else if (existing.length < 30) await tx.insert(prepTopics).values({ userId, assessmentId: a.assessmentId, personalAssessmentId: a.assessmentId ? null : a.personalAssessmentId, title: topic.slice(0, 200), weak: true });
      }
    }
    // Practice results feed the mastery model (only with personalization on).
    if (settings.personalization) await recordPractice(tx, userId, a.subjectId, today, graded.perTopic);
    const [plan] = key ? await tx.select({ id: studyPlans.id }).from(studyPlans).where(and(eq(studyPlans.userId, userId), eq(studyPlans.status, "active"), a.assessmentId ? eq(studyPlans.assessmentId, a.assessmentId) : eq(studyPlans.personalAssessmentId, a.personalAssessmentId!))) : [];
    return { key, hasPlan: Boolean(plan) };
  });
  if (done === null) return { ok: false, error: "invalid" };
  // Adaptive step: an existing plan is rebuilt with the new results.
  if (done.key && done.hasPlan) {
    const assessment = await getAssessment(userId, done.key, await getLocale());
    if (assessment && assessment.date >= today) await generatePlan(userId, assessment, { today, grade: viewer.profile.classGrade ?? null });
  }
  revalidatePath(`/prepare/practice/${attemptId}`);
  if (done.key) revalidatePath(`/prepare/${done.key}`);
  return { ok: true };
}
