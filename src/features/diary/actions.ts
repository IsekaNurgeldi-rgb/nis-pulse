"use server";
import { and, eq, isNull, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { diaryEntries, reminders } from "@/db/schema";
import { nextReminderTime } from "@/lib/recurrence";
import { zonedToUtc } from "@/lib/time-zone";
import { getViewer } from "@/server/session";
import { entrySchema, reminderSchema, type EntryInput, type ReminderInput } from "./schema";

type Result = { ok: true; id?: string } | { ok: false; error: string };

async function ctx() {
  const viewer = await getViewer();
  if (!viewer?.profile) return null;
  return { userId: viewer.user.id, tz: viewer.profile.cityTimezone ?? "Asia/Almaty" };
}

function done() {
  revalidatePath("/diary");
  revalidatePath("/home");
}

export async function saveEntry(input: EntryInput): Promise<Result> {
  const c = await ctx();
  if (!c) return { ok: false, error: "unauthorized" };
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message === "end_before_start" ? "end_before_start" : parsed.error.issues[0]?.message === "date_required" ? "date_required" : "invalid" };
  const v = parsed.data;
  const values = {
    kind: v.kind,
    title: v.title,
    body: v.body || null,
    category: v.category || null,
    date: v.date ?? null,
    startTime: v.date ? (v.startTime ?? null) : null,
    endTime: v.date && v.startTime ? (v.endTime ?? null) : null,
    recurrence: v.date ? v.recurrence : ("none" as const),
    repeatUntil: v.date && v.recurrence !== "none" ? (v.repeatUntil ?? null) : null,
    aiVisible: v.aiVisible,
  };
  if (v.remindBefore !== undefined && v.remindBefore !== null) {
    if (!values.date) return { ok: false, error: "reminder_needs_date" };
    const at = new Date(zonedToUtc(values.date, values.startTime ?? "18:00", c.tz).getTime() - v.remindBefore * 60_000);
    if (at <= new Date() && values.recurrence === "none") return { ok: false, error: "reminder_in_past" };
  }
  const id = await withUser(c.userId, async (tx) => {
    let entryId = v.id ?? null;
    if (entryId) {
      const [row] = await tx.update(diaryEntries).set({ ...values, updatedAt: new Date() }).where(eq(diaryEntries.id, entryId)).returning({ id: diaryEntries.id });
      if (!row) return null;
    } else {
      const [row] = await tx.insert(diaryEntries).values({ userId: c.userId, ...values }).returning({ id: diaryEntries.id });
      entryId = row.id;
    }
    if (v.remindBefore !== undefined) {
      await tx.delete(reminders).where(eq(reminders.entryId, entryId));
      if (v.remindBefore !== null && values.date) {
        const at = new Date(zonedToUtc(values.date, values.startTime ?? "18:00", c.tz).getTime() - v.remindBefore * 60_000);
        const remindAt = at > new Date() ? at : nextReminderTime(at, values.recurrence, new Date());
        if (remindAt) await tx.insert(reminders).values({ userId: c.userId, entryId, title: values.title, remindAt, recurrence: values.recurrence });
      }
    }
    return entryId;
  });
  if (!id) return { ok: false, error: "invalid" };
  done();
  return { ok: true, id };
}

export async function deleteEntry(id: string): Promise<Result> {
  const c = await ctx();
  if (!c || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  await withUser(c.userId, (tx) => tx.delete(diaryEntries).where(eq(diaryEntries.id, id)));
  done();
  return { ok: true };
}

export async function setEntryDone(id: string, isDone: boolean): Promise<Result> {
  const c = await ctx();
  if (!c || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  await withUser(c.userId, (tx) => tx.update(diaryEntries).set({ doneAt: isDone ? new Date() : null }).where(eq(diaryEntries.id, id)));
  done();
  return { ok: true };
}

export async function createReminder(input: ReminderInput): Promise<Result> {
  const c = await ctx();
  if (!c) return { ok: false, error: "unauthorized" };
  const parsed = reminderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const v = parsed.data;
  const at = zonedToUtc(v.date, v.time, c.tz);
  if (at <= new Date() && v.recurrence === "none") return { ok: false, error: "in_past" };
  const remindAt = at > new Date() ? at : nextReminderTime(at, v.recurrence, new Date())!;
  await withUser(c.userId, (tx) => tx.insert(reminders).values({ userId: c.userId, title: v.title, description: v.description || null, remindAt, recurrence: v.recurrence, sound: v.sound }));
  done();
  return { ok: true };
}

export async function deleteReminder(id: string): Promise<Result> {
  const c = await ctx();
  if (!c || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  await withUser(c.userId, (tx) => tx.delete(reminders).where(eq(reminders.id, id)));
  done();
  return { ok: true };
}

/** Called by the browser when a reminder fired: recurring ones move to the next time. */
export async function acknowledgeReminder(id: string): Promise<Result> {
  const c = await ctx();
  if (!c || !z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  await withUser(c.userId, async (tx) => {
    const [r] = await tx.select().from(reminders).where(and(eq(reminders.id, id), isNull(reminders.doneAt), lte(reminders.remindAt, new Date(Date.now() + 60_000))));
    if (!r) return;
    const next = nextReminderTime(r.remindAt, r.recurrence, new Date());
    if (next) await tx.update(reminders).set({ remindAt: next, updatedAt: new Date() }).where(eq(reminders.id, id));
    else await tx.update(reminders).set({ doneAt: new Date() }).where(eq(reminders.id, id));
  });
  done();
  return { ok: true };
}

/** Reminders due within the next `hours` (used by the in-browser scheduler). */
export async function upcomingReminders(hours = 24): Promise<{ id: string; title: string; description: string | null; at: string; sound: boolean }[]> {
  const c = await ctx();
  if (!c || !Number.isInteger(hours) || hours < 1 || hours > 168) return [];
  const rows = await withUser(c.userId, (tx) =>
    tx.select().from(reminders).where(and(eq(reminders.userId, c.userId), isNull(reminders.doneAt), lte(reminders.remindAt, new Date(Date.now() + hours * 3600_000)))).limit(50),
  );
  return rows.map((r) => ({ id: r.id, title: r.title, description: r.description, at: r.remindAt.toISOString(), sound: r.sound }));
}
