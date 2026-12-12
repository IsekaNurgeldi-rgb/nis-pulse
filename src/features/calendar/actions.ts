"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { academicCalendars, academicPeriods } from "@/db/schema";
import { publicHolidaysFor, validateCalendar, type CalendarPeriod } from "@/lib/academic-calendar";
import { audit } from "@/server/audit";
import { getViewer } from "@/server/session";

type Result = { ok: true; id?: string } | { ok: false; error: string };

async function adminId() {
  const v = await getViewer();
  return v?.isAnyAdmin ? v.user.id : null;
}

const calendarSchema = z.object({
  schoolId: z.uuid().nullable(),
  academicYear: z.number().int().min(2024).max(2100),
  status: z.enum(["unconfirmed", "confirmed"]),
  source: z.string().trim().max(500).optional().default(""),
  schoolDaysPerWeek: z.union([z.literal(5), z.literal(6)]),
});

export async function saveCalendar(input: z.input<typeof calendarSchema>): Promise<Result> {
  const userId = await adminId();
  if (!userId) return { ok: false, error: "forbidden" };
  const p = calendarSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const v = p.data;
  // "Confirmed" needs a source the dates come from.
  if (v.status === "confirmed" && !v.source) return { ok: false, error: "source_required" };
  try {
    const id = await withUser(userId, async (tx) => {
      const scope = and(eq(academicCalendars.academicYear, v.academicYear), v.schoolId ? eq(academicCalendars.schoolId, v.schoolId) : isNull(academicCalendars.schoolId));
      const [existing] = await tx.select({ id: academicCalendars.id }).from(academicCalendars).where(scope);
      const values = { status: v.status, source: v.source || null, schoolDaysPerWeek: v.schoolDaysPerWeek, updatedBy: userId };
      let calId = existing?.id;
      if (calId) await tx.update(academicCalendars).set(values).where(eq(academicCalendars.id, calId));
      else [{ id: calId }] = await tx.insert(academicCalendars).values({ ...values, schoolId: v.schoolId, academicYear: v.academicYear }).returning({ id: academicCalendars.id });
      await audit(tx, userId, "calendar.save", { type: "academic_calendar", id: calId! }, { status: v.status, year: v.academicYear });
      return calId!;
    });
    revalidatePath("/", "layout");
    return { ok: true, id };
  } catch {
    return { ok: false, error: "forbidden" };
  }
}

const periodSchema = z
  .object({
    calendarId: z.uuid(),
    kind: z.enum(["quarter", "holiday", "day_off", "workday"]),
    quarter: z.number().int().min(1).max(4).nullable(),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    title: z.string().trim().max(120).optional().default(""),
  })
  .refine((v) => v.endsOn >= v.startsOn, "range")
  .refine((v) => (v.kind === "quarter") === (v.quarter !== null), "quarter");

export async function addPeriod(input: z.input<typeof periodSchema>): Promise<Result> {
  const userId = await adminId();
  if (!userId) return { ok: false, error: "forbidden" };
  const p = periodSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const v = p.data;
  try {
    const res = await withUser(userId, async (tx) => {
      const [cal] = await tx.select().from(academicCalendars).where(eq(academicCalendars.id, v.calendarId));
      if (!cal) return { error: "invalid" };
      const existing = await tx.select().from(academicPeriods).where(eq(academicPeriods.calendarId, cal.id));
      const next: CalendarPeriod[] = [...existing, { kind: v.kind, quarter: v.quarter, startsOn: v.startsOn, endsOn: v.endsOn, title: v.title || null }];
      const issues = validateCalendar(cal.academicYear, next);
      if (issues.length) return { error: issues[0] };
      await tx.insert(academicPeriods).values({ calendarId: cal.id, kind: v.kind, quarter: v.quarter, startsOn: v.startsOn, endsOn: v.endsOn, title: v.title || null });
      await audit(tx, userId, "calendar.period_add", { type: "academic_calendar", id: cal.id }, { kind: v.kind, startsOn: v.startsOn, endsOn: v.endsOn });
      return { error: null };
    });
    if (res.error) return { ok: false, error: res.error };
  } catch {
    return { ok: false, error: "forbidden" };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deletePeriod(id: string): Promise<Result> {
  const userId = await adminId();
  if (!userId || !z.uuid().safeParse(id).success) return { ok: false, error: "forbidden" };
  await withUser(userId, async (tx) => {
    const rows = await tx.delete(academicPeriods).where(eq(academicPeriods.id, id)).returning({ calendarId: academicPeriods.calendarId });
    if (rows[0]) await audit(tx, userId, "calendar.period_delete", { type: "academic_calendar", id: rows[0].calendarId }, { periodId: id });
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Adds Kazakhstan's fixed-date public holidays that are not in the calendar yet. */
export async function addPublicHolidays(calendarId: string): Promise<Result> {
  const userId = await adminId();
  if (!userId || !z.uuid().safeParse(calendarId).success) return { ok: false, error: "forbidden" };
  try {
    await withUser(userId, async (tx) => {
      const [cal] = await tx.select().from(academicCalendars).where(eq(academicCalendars.id, calendarId));
      if (!cal) return;
      const existing = await tx.select({ startsOn: academicPeriods.startsOn, kind: academicPeriods.kind }).from(academicPeriods).where(eq(academicPeriods.calendarId, cal.id));
      const missing = publicHolidaysFor(cal.academicYear).filter((h) => !existing.some((e) => e.kind === "day_off" && e.startsOn === h.startsOn));
      if (missing.length) await tx.insert(academicPeriods).values(missing.map((h) => ({ calendarId: cal.id, kind: h.kind, quarter: null, startsOn: h.startsOn, endsOn: h.endsOn, title: h.title })));
      await audit(tx, userId, "calendar.public_holidays", { type: "academic_calendar", id: cal.id }, { added: missing.length });
    });
  } catch {
    return { ok: false, error: "forbidden" };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
