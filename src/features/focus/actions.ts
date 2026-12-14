"use server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { focusSessions, plants, studyPlanItems } from "@/db/schema";
import { ADULT_SECONDS, focusedSeconds, MAX_GROWTH_PER_SESSION, MIN_SESSION_SECONDS } from "@/lib/focus";
import { getSession } from "@/server/session";

type Result = { ok: true } | { ok: false; error: string };

async function uid() {
  return (await getSession())?.user.id ?? null;
}

const startSchema = z.object({
  method: z.enum(["pomodoro", "52_17", "flowtime", "micro", "deep", "custom"]),
  plannedMinutes: z.number().int().min(1).max(180).nullable(),
  subjectId: z.uuid().nullable(),
  topic: z.string().trim().max(200).optional().default(""),
  species: z.enum(["oak", "sakura", "spruce"]).default("oak"),
  planItemId: z.uuid().nullable().optional().default(null),
});

export async function startFocus(input: z.input<typeof startSchema>): Promise<Result> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  try {
    await withUser(userId, async (tx) => {
      let [plant] = await tx.select().from(plants).where(and(eq(plants.userId, userId), isNull(plants.gardenedAt)));
      if (!plant) [plant] = await tx.insert(plants).values({ userId, species: v.species, subjectId: v.subjectId }).returning();
      await tx.insert(focusSessions).values({
        userId,
        plantId: plant.id,
        subjectId: v.subjectId,
        topic: v.topic || null,
        planItemId: v.planItemId,
        method: v.method,
        plannedSeconds: v.method === "flowtime" ? null : (v.plannedMinutes ?? 25) * 60,
      });
    });
  } catch {
    // The partial unique index allows only one active session per student.
    return { ok: false, error: "already_active" };
  }
  revalidatePath("/focus");
  revalidatePath("/home");
  return { ok: true };
}

export async function pauseFocus(paused: boolean): Promise<Result> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  await withUser(userId, async (tx) => {
    // FOR UPDATE: two taps or two tabs at once must not add the pause twice.
    const [s] = await tx.select().from(focusSessions).where(and(eq(focusSessions.userId, userId), eq(focusSessions.status, "active"))).for("update");
    if (!s) return;
    if (paused && !s.pausedAt) await tx.update(focusSessions).set({ pausedAt: new Date(), updatedAt: new Date() }).where(eq(focusSessions.id, s.id));
    if (!paused && s.pausedAt) {
      const add = Math.max(0, Math.round((Date.now() - s.pausedAt.getTime()) / 1000));
      await tx.update(focusSessions).set({ pausedAt: null, pausedSeconds: s.pausedSeconds + add, updatedAt: new Date() }).where(eq(focusSessions.id, s.id));
    }
  });
  revalidatePath("/focus");
  return { ok: true };
}

/** Ends the active session. Time is computed on the server from timestamps; planned sessions never count past their length. */
export async function finishFocus(save: boolean): Promise<{ ok: true; counted: number; planItemId: string | null } | { ok: false; error: string }> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const counted = await withUser(userId, async (tx) => {
    // FOR UPDATE: a double tap, two tabs or an offline replay must not count the time twice.
    const [s] = await tx.select().from(focusSessions).where(and(eq(focusSessions.userId, userId), eq(focusSessions.status, "active"))).for("update");
    if (!s) return { counted: 0, planItemId: null };
    const now = new Date();
    let focused = focusedSeconds(s, now);
    if (s.plannedSeconds) focused = Math.min(focused, s.plannedSeconds);
    const keep = save && focused >= MIN_SESSION_SECONDS;
    await tx.update(focusSessions).set({ status: keep ? "completed" : "cancelled", endedAt: now, focusedSeconds: keep ? focused : 0, pausedAt: null, updatedAt: now }).where(eq(focusSessions.id, s.id));
    if (keep && s.plantId) {
      const growth = Math.min(focused, MAX_GROWTH_PER_SESSION);
      await tx.update(plants).set({ growthSeconds: sql`least(${plants.growthSeconds} + ${growth}, ${ADULT_SECONDS})`, updatedAt: now }).where(eq(plants.id, s.plantId));
    }
    // Focus time counts toward the plan item, but never marks it as learned on its own.
    if (keep && s.planItemId) await tx.update(studyPlanItems).set({ focusSeconds: sql`${studyPlanItems.focusSeconds} + ${focused}`, updatedAt: now }).where(eq(studyPlanItems.id, s.planItemId));
    return { counted: keep ? focused : 0, planItemId: keep ? s.planItemId : null };
  });
  revalidatePath("/focus");
  revalidatePath("/home");
  revalidatePath("/weekly");
  revalidatePath("/prepare", "layout");
  return { ok: true, ...counted };
}

/** Moves a fully grown tree to the garden so a new one can be planted. */
export async function gardenPlant(): Promise<Result> {
  const userId = await uid();
  if (!userId) return { ok: false, error: "unauthorized" };
  const moved = await withUser(userId, async (tx) => {
    const rows = await tx.update(plants).set({ gardenedAt: new Date() }).where(and(eq(plants.userId, userId), isNull(plants.gardenedAt), sql`${plants.growthSeconds} >= ${ADULT_SECONDS}`)).returning({ id: plants.id });
    return rows.length > 0;
  });
  revalidatePath("/focus");
  revalidatePath("/home");
  return moved ? { ok: true } : { ok: false, error: "not_grown" };
}
