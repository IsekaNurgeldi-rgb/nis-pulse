import "server-only";
import { and, desc, eq, gte, isNull, isNotNull } from "drizzle-orm";
import { withUser } from "@/db";
import { focusSessions, plants, subjects } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";

export async function getFocusState(userId: string) {
  return withUser(userId, async (tx) => {
    const [active] = await tx.select().from(focusSessions).where(and(eq(focusSessions.userId, userId), eq(focusSessions.status, "active")));
    const [plant] = await tx.select().from(plants).where(and(eq(plants.userId, userId), isNull(plants.gardenedAt)));
    return { active: active ?? null, plant: plant ?? null };
  });
}

export async function getGarden(userId: string, locale: string) {
  const rows = await withUser(userId, (tx) =>
    tx.select({ p: plants, subjectName: subjects.name }).from(plants).leftJoin(subjects, eq(subjects.id, plants.subjectId)).where(and(eq(plants.userId, userId), isNotNull(plants.gardenedAt))).orderBy(desc(plants.gardenedAt)).limit(100),
  );
  return rows.map(({ p, subjectName }) => ({ ...p, subject: subjectName ? pickLocalized(subjectName, locale) : null }));
}

export async function getFocusStats(userId: string, locale: string, since: Date) {
  const rows = await withUser(userId, (tx) =>
    tx
      .select({ s: focusSessions, subjectName: subjects.name })
      .from(focusSessions)
      .leftJoin(subjects, eq(subjects.id, focusSessions.subjectId))
      .where(and(eq(focusSessions.userId, userId), eq(focusSessions.status, "completed"), gte(focusSessions.startedAt, since)))
      .orderBy(desc(focusSessions.startedAt))
      .limit(500),
  );
  return rows.map(({ s, subjectName }) => ({ ...s, subject: subjectName ? pickLocalized(subjectName, locale) : null }));
}
