"use server";
import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { consents, userProfiles, userSettings, users } from "@/db/schema";
import { CONSENT_VERSION, goalsSchema, nameSchema, schoolClassSchema } from "@/features/onboarding/schema";
import { LOCALES } from "@/i18n/config";
import { audit } from "@/server/audit";
import { resolveClass, SchoolClassError } from "@/server/school-class";
import { getSession } from "@/server/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function sessionUserId() {
  const session = await getSession();
  return session?.user.id ?? null;
}

export async function updateName(name: string): Promise<ActionResult> {
  const userId = await sessionUserId();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = nameSchema.safeParse(name);
  if (!parsed.success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => tx.update(users).set({ name: parsed.data }).where(eq(users.id, userId)));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateSchoolClass(input: z.input<typeof schoolClassSchema>): Promise<ActionResult> {
  const userId = await sessionUserId();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = schoolClassSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    await withUser(userId, async (tx) => {
      const classId = await resolveClass(tx, parsed.data);
      await tx
        .update(userProfiles)
        .set({ cityId: parsed.data.cityId, schoolId: parsed.data.schoolId, classId })
        .where(eq(userProfiles.userId, userId));
    });
  } catch (e) {
    if (e instanceof SchoolClassError) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateMaterialsLocale(locale: string): Promise<ActionResult> {
  const userId = await sessionUserId();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = z.enum(LOCALES).safeParse(locale);
  if (!parsed.success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) =>
    tx.update(userSettings).set({ materialsLocale: parsed.data }).where(eq(userSettings.userId, userId)),
  );
  return { ok: true };
}

export async function updateGoals(goals: string[]): Promise<ActionResult> {
  const userId = await sessionUserId();
  if (!userId) return { ok: false, error: "unauthorized" };
  const parsed = goalsSchema.safeParse(goals);
  if (!parsed.success) return { ok: false, error: "invalid" };
  await withUser(userId, (tx) => tx.update(userProfiles).set({ goals: parsed.data }).where(eq(userProfiles.userId, userId)));
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Grants or revokes consent to process study data with the AI model. */
export async function setAiConsent(granted: boolean): Promise<ActionResult> {
  const userId = await sessionUserId();
  if (!userId) return { ok: false, error: "unauthorized" };
  await withUser(userId, async (tx) => {
    const active = and(eq(consents.userId, userId), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt));
    if (granted) {
      const [existing] = await tx.select({ id: consents.id }).from(consents).where(active);
      if (!existing) await tx.insert(consents).values({ userId, kind: "ai_processing", version: CONSENT_VERSION });
    } else {
      await tx.update(consents).set({ revokedAt: new Date() }).where(active);
    }
  });
  revalidatePath("/profile");
  return { ok: true };
}

/**
 * Deletes the account and, by cascade, every personal row. Only the
 * anonymised audit entry (actor set to null by the FK) remains.
 */
export async function deleteAccount(confirmation: string, expected: string): Promise<ActionResult> {
  const userId = await sessionUserId();
  if (!userId) return { ok: false, error: "unauthorized" };
  if (confirmation.trim().toUpperCase() !== expected.trim().toUpperCase() || expected.trim().length < 3) {
    return { ok: false, error: "confirmation" };
  }
  await withUser(userId, async (tx) => {
    await audit(tx, userId, "account.delete", { type: "user", id: userId });
    await tx.delete(users).where(eq(users.id, userId));
  });
  const jar = await cookies();
  for (const c of jar.getAll()) {
    if (c.name.includes("nis-pulse")) jar.delete(c.name);
  }
  return { ok: true };
}
