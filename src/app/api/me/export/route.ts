import { eq } from "drizzle-orm";
import { withUser } from "@/db";
import { classes, consents, roleAssignments, schools, sessions, userProfiles, userSettings, users } from "@/db/schema";
import { getSession } from "@/server/session";

/** Download of everything NIS Pulse stores about the signed-in student. */
export async function GET() {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const userId = session.user.id;
  const data = await withUser(userId, async (tx) => {
    const [account] = await tx
      .select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, userId));
    const [profile] = await tx
      .select({
        goals: userProfiles.goals,
        onboardedAt: userProfiles.onboardedAt,
        school: schools.name,
        grade: classes.grade,
        letter: classes.letter,
        academicYear: classes.academicYear,
      })
      .from(userProfiles)
      .leftJoin(schools, eq(schools.id, userProfiles.schoolId))
      .leftJoin(classes, eq(classes.id, userProfiles.classId))
      .where(eq(userProfiles.userId, userId));
    const [settings] = await tx
      .select({ uiLocale: userSettings.uiLocale, materialsLocale: userSettings.materialsLocale, theme: userSettings.theme })
      .from(userSettings)
      .where(eq(userSettings.userId, userId));
    const consentRows = await tx
      .select({ kind: consents.kind, version: consents.version, grantedAt: consents.grantedAt, revokedAt: consents.revokedAt })
      .from(consents)
      .where(eq(consents.userId, userId));
    const roles = await tx.select({ role: roleAssignments.role, createdAt: roleAssignments.createdAt }).from(roleAssignments).where(eq(roleAssignments.userId, userId));
    const sessionRows = await tx
      .select({ createdAt: sessions.createdAt, expiresAt: sessions.expiresAt, ipAddress: sessions.ipAddress, userAgent: sessions.userAgent })
      .from(sessions)
      .where(eq(sessions.userId, userId));
    return { account, profile: profile ?? null, settings: settings ?? null, consents: consentRows, roles, sessions: sessionRows };
  });
  const body = JSON.stringify({ exportedAt: new Date().toISOString(), format: "nis-pulse-export/1", ...data }, null, 2);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="nis-pulse-export-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
