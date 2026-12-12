import "server-only";
import { and, asc, eq, gte, isNull, lte, ne, or } from "drizzle-orm";
import { withUser } from "@/db";
import { diaryEntries, reminders } from "@/db/schema";
import { occurrences } from "@/lib/recurrence";

export type DiaryEntry = typeof diaryEntries.$inferSelect;
export type Occurrence = { entry: DiaryEntry; date: string };

/** Dated entries expanded into occurrences within [from, to], plus undated notes/todos. */
export async function getDiary(userId: string, from: string, to: string) {
  const rows = await withUser(userId, (tx) =>
    tx
      .select()
      .from(diaryEntries)
      .where(and(eq(diaryEntries.userId, userId), or(isNull(diaryEntries.date), and(lte(diaryEntries.date, to), or(gte(diaryEntries.date, from), and(ne(diaryEntries.recurrence, "none"), or(isNull(diaryEntries.repeatUntil), gte(diaryEntries.repeatUntil, from))))))))
      .orderBy(asc(diaryEntries.date), asc(diaryEntries.startTime), asc(diaryEntries.createdAt))
      .limit(1000),
  );
  const dated: Occurrence[] = [];
  const undated: DiaryEntry[] = [];
  for (const e of rows) {
    if (!e.date) undated.push(e);
    else for (const d of occurrences(e.date, e.recurrence, from, to, e.repeatUntil)) dated.push({ entry: e, date: d });
  }
  dated.sort((a, b) => (a.date + (a.entry.startTime ?? "")).localeCompare(b.date + (b.entry.startTime ?? "")));
  return { dated, undated };
}

export async function searchDiary(userId: string, q: string, category?: string) {
  const needle = q.toLowerCase();
  const rows = await withUser(userId, (tx) => tx.select().from(diaryEntries).where(eq(diaryEntries.userId, userId)).orderBy(asc(diaryEntries.createdAt)).limit(2000));
  return rows.filter((e) => (!needle || e.title.toLowerCase().includes(needle) || (e.body ?? "").toLowerCase().includes(needle)) && (!category || e.category === category)).reverse();
}

export async function getReminders(userId: string) {
  return withUser(userId, (tx) => tx.select().from(reminders).where(and(eq(reminders.userId, userId), isNull(reminders.doneAt))).orderBy(asc(reminders.remindAt)).limit(200));
}

export async function getCategories(userId: string) {
  const rows = await withUser(userId, (tx) => tx.selectDistinct({ c: diaryEntries.category }).from(diaryEntries).where(eq(diaryEntries.userId, userId)));
  return rows.map((r) => r.c).filter((c): c is string => Boolean(c)).sort();
}
