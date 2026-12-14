"use server";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { aiConversations, aiMemories, aiMessages, consents } from "@/db/schema";
import { TOOL_PAGES } from "@/server/ai/tools";
import { MENTOR_MODES, aiConfigured, runTurn, type MentorMode } from "@/server/ai/agent";
import { localDate } from "@/lib/dates";
import { getMentorSettings } from "@/server/mentor";
import { getClassSchedule } from "@/server/schedule";
import { getLocale } from "next-intl/server";
import { getViewer } from "@/server/session";

export type SendResult =
  | { ok: true; conversationId: string; reply: { text: string; toolsUsed: string[] } }
  | { ok: false; error: "unauthorized" | "invalid" | "no_consent" | "not_configured" | "refused" | "rate_limited" | "unavailable" | "too_many"; conversationId?: string };

const HOURLY_LIMIT = 40;

export async function sendMessage(conversationId: string | null, text: string, mode: MentorMode = "chat"): Promise<SendResult> {
  const viewer = await getViewer();
  if (!viewer?.profile) return { ok: false, error: "unauthorized" };
  const body = text.trim();
  if (!body || body.length > 4000 || (conversationId && !z.uuid().safeParse(conversationId).success) || !MENTOR_MODES.includes(mode)) return { ok: false, error: "invalid" };
  const userId = viewer.user.id;

  const pre = await withUser(userId, async (tx) => {
    const [consent] = await tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, userId), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt)));
    // The free local helper sends nothing outside our server, so it needs no AI consent.
    if (!consent && (await aiConfigured())) return { error: "no_consent" as const };
    const [{ n }] = await tx.select({ n: count() }).from(aiMessages).where(and(eq(aiMessages.userId, userId), eq(aiMessages.role, "user"), gt(aiMessages.createdAt, new Date(Date.now() - 3600_000))));
    if (n >= HOURLY_LIMIT) return { error: "too_many" as const };
    let id = conversationId;
    if (id) {
      const [c] = await tx.select({ id: aiConversations.id }).from(aiConversations).where(eq(aiConversations.id, id));
      if (!c) return { error: "invalid" as const };
    } else {
      const [c] = await tx.insert(aiConversations).values({ userId, title: body.slice(0, 80) }).returning({ id: aiConversations.id });
      id = c.id;
    }
    return { id };
  });
  if ("error" in pre) return { ok: false, error: pre.error! };

  const locale = await getLocale();
  const timeZone = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const today = localDate(new Date(), timeZone);
  // Only what the request needs goes to the provider: no name, e-mail or contacts.
  const [settings, todaySchedule] = await Promise.all([
    getMentorSettings(userId),
    getClassSchedule(userId, viewer.profile.classId, locale, { from: today, to: today }),
  ]);
  const result = await runTurn(
    { userId, classId: viewer.profile.classId, locale, timeZone, grade: viewer.profile.classGrade ?? null, goals: viewer.profile.goals ?? [], personalization: settings.personalization },
    pre.id,
    body,
    mode,
    todaySchedule.assessments.length > 0,
  );
  if (!result.ok) {
    // Keep the student's message so nothing they typed is lost.
    await withUser(userId, (tx) => tx.insert(aiMessages).values({ conversationId: pre.id, userId, role: "user", text: body }));
    revalidatePath("/ai");
    return { ok: false, error: result.error, conversationId: pre.id };
  }
  await withUser(userId, async (tx) => {
    await tx.insert(aiMessages).values({ conversationId: pre.id, userId, role: "user", text: body });
    await tx.insert(aiMessages).values({ conversationId: pre.id, userId, role: "assistant", text: result.text.slice(0, 20000), toolsUsed: result.toolsUsed });
    await tx.update(aiConversations).set({ updatedAt: new Date() }).where(eq(aiConversations.id, pre.id));
  });
  revalidatePath("/ai");
  // Pulse AI may have changed tasks, the diary or the schedule: refresh those pages too.
  for (const path of new Set(result.toolsUsed.flatMap((n) => TOOL_PAGES[n] ?? []))) revalidatePath(path);
  return { ok: true, conversationId: pre.id, reply: { text: result.text, toolsUsed: result.toolsUsed } };
}

async function uid() {
  return (await getViewer())?.user.id ?? null;
}

export async function deleteConversation(id: string) {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(id).success) return { ok: false };
  await withUser(userId, (tx) => tx.delete(aiConversations).where(eq(aiConversations.id, id)));
  revalidatePath("/ai");
  return { ok: true };
}

export async function deleteMemory(id: string) {
  const userId = await uid();
  if (!userId || !z.uuid().safeParse(id).success) return { ok: false };
  await withUser(userId, (tx) => tx.delete(aiMemories).where(eq(aiMemories.id, id)));
  revalidatePath("/ai");
  return { ok: true };
}

export async function addMemory(fact: string) {
  const userId = await uid();
  const v = fact.trim();
  if (!userId || v.length < 3 || v.length > 300) return { ok: false };
  await withUser(userId, (tx) => tx.insert(aiMemories).values({ userId, fact: v }));
  revalidatePath("/ai");
  return { ok: true };
}
