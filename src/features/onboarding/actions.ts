"use server";
import { and, asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, withUser } from "@/db";
import { classes, consents, userProfiles, userSettings, users } from "@/db/schema";
import { LOCALE_COOKIE } from "@/i18n/config";
import { academicYearStart } from "@/lib/academic-year";
import { resolveClass, SchoolClassError } from "@/server/school-class";
import { getSession } from "@/server/session";
import { z } from "zod";
import { CONSENT_VERSION, onboardingSchema, type OnboardingInput } from "./schema";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Letters of classes that already exist for a school and grade this year. */
export async function listClassLetters(schoolId: string, grade: number): Promise<string[]> {
  const session = await getSession();
  if (!session) return [];
  const parsed = z.object({ schoolId: z.uuid(), grade: z.number().int().min(1).max(12) }).safeParse({ schoolId, grade });
  if (!parsed.success) return [];
  const rows = await db
    .select({ letter: classes.letter })
    .from(classes)
    .where(
      and(
        eq(classes.schoolId, parsed.data.schoolId),
        eq(classes.grade, parsed.data.grade),
        eq(classes.academicYear, academicYearStart(new Date())),
      ),
    )
    .orderBy(asc(classes.letter));
  return rows.map((r) => r.letter);
}

export async function completeOnboarding(input: OnboardingInput): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "unauthorized" };
  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  const userId = session.user.id;

  try {
    await withUser(userId, async (tx) => {
      const classId = await resolveClass(tx, v);
      const now = new Date();
      await tx.update(users).set({ name: v.name }).where(eq(users.id, userId));
      await tx
        .insert(userProfiles)
        .values({ userId, cityId: v.cityId, schoolId: v.schoolId, classId, goals: v.goals, onboardedAt: now })
        .onConflictDoUpdate({
          target: userProfiles.userId,
          set: { cityId: v.cityId, schoolId: v.schoolId, classId, goals: v.goals, onboardedAt: now },
        });
      await tx
        .insert(userSettings)
        .values({ userId, uiLocale: v.uiLocale, materialsLocale: v.materialsLocale })
        .onConflictDoUpdate({
          target: userSettings.userId,
          set: { uiLocale: v.uiLocale, materialsLocale: v.materialsLocale },
        });
      const kinds = [
        "terms",
        "privacy",
        ...(v.ageGroup === "minor" ? (["parental"] as const) : []),
        ...(v.aiConsent ? (["ai_processing"] as const) : []),
      ] as const;
      await tx.insert(consents).values(kinds.map((kind) => ({ userId, kind, version: CONSENT_VERSION })));
    });
  } catch (e) {
    if (e instanceof SchoolClassError) return { ok: false, error: e.message };
    throw e;
  }

  (await cookies()).set(LOCALE_COOKIE, v.uiLocale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return { ok: true };
}
