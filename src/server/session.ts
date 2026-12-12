import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { withUser } from "@/db";
import { classes, cities, roleAssignments, schools, userProfiles, userSettings } from "@/db/schema";
import { auth } from "@/lib/auth";

export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/** Returns the signed-in user or redirects to sign-in. */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session.user;
}

export type Role = "student" | "class_editor" | "school_admin" | "platform_admin";

/**
 * Everything the app shell needs about the current student, read through RLS.
 * Contains no other student's data.
 */
export const getViewer = cache(async () => {
  const session = await getSession();
  if (!session) return null;
  const { user } = session;
  return withUser(user.id, async (tx) => {
    const [profile] = await tx
      .select({
        onboardedAt: userProfiles.onboardedAt,
        goals: userProfiles.goals,
        cityId: userProfiles.cityId,
        schoolId: userProfiles.schoolId,
        classId: userProfiles.classId,
        cityName: cities.name,
        cityTimezone: cities.timezone,
        schoolName: schools.name,
        classGrade: classes.grade,
        classLetter: classes.letter,
        classStatus: classes.status,
      })
      .from(userProfiles)
      .leftJoin(cities, eq(cities.id, userProfiles.cityId))
      .leftJoin(schools, eq(schools.id, userProfiles.schoolId))
      .leftJoin(classes, eq(classes.id, userProfiles.classId))
      .where(eq(userProfiles.userId, user.id));
    const [settings] = await tx.select().from(userSettings).where(eq(userSettings.userId, user.id));
    const roles = await tx
      .select({ role: roleAssignments.role, schoolId: roleAssignments.schoolId, classId: roleAssignments.classId })
      .from(roleAssignments)
      .where(eq(roleAssignments.userId, user.id));
    return {
      user: { id: user.id, name: user.name, email: user.email },
      profile: profile ?? null,
      settings: settings ?? null,
      roles,
      isPlatformAdmin: roles.some((r) => r.role === "platform_admin"),
      isAnyAdmin: roles.some((r) => r.role === "platform_admin" || r.role === "school_admin"),
    };
  });
});

export type Viewer = NonNullable<Awaited<ReturnType<typeof getViewer>>>;

/** Signed in and finished onboarding, otherwise redirects. */
export async function requireViewer(): Promise<Viewer & { profile: NonNullable<Viewer["profile"]> }> {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.profile?.onboardedAt) redirect("/onboarding");
  return viewer as Viewer & { profile: NonNullable<Viewer["profile"]> };
}

export async function requirePlatformAdmin() {
  const viewer = await requireViewer();
  if (!viewer.isPlatformAdmin) redirect("/home");
  return viewer;
}
