import "server-only";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { withUser } from "@/db";
import { academicCalendars, academicPeriods } from "@/db/schema";
import type { CalendarData } from "@/lib/academic-calendar";

/** The calendar for a school and year: the school's own one wins over the NIS-wide default. */
export async function getCalendar(userId: string, schoolId: string | null, academicYear: number): Promise<(CalendarData & { id: string; schoolId: string | null }) | null> {
  return withUser(userId, async (tx) => {
    const rows = await tx
      .select()
      .from(academicCalendars)
      .where(and(eq(academicCalendars.academicYear, academicYear), schoolId ? or(eq(academicCalendars.schoolId, schoolId), isNull(academicCalendars.schoolId)) : isNull(academicCalendars.schoolId)));
    const cal = rows.find((r) => r.schoolId) ?? rows[0];
    if (!cal) return null;
    const periods = await tx.select().from(academicPeriods).where(eq(academicPeriods.calendarId, cal.id)).orderBy(asc(academicPeriods.startsOn));
    return {
      id: cal.id,
      schoolId: cal.schoolId,
      academicYear: cal.academicYear,
      status: cal.status,
      source: cal.source,
      schoolDaysPerWeek: cal.schoolDaysPerWeek,
      periods: periods.map((p) => ({ kind: p.kind, quarter: p.quarter, startsOn: p.startsOn, endsOn: p.endsOn, title: p.title })),
    };
  });
}

/** Admin view: every calendar the viewer may see, with periods (ids included). */
export async function listCalendars(userId: string, academicYear: number) {
  return withUser(userId, async (tx) => {
    const cals = await tx.select().from(academicCalendars).where(eq(academicCalendars.academicYear, academicYear));
    const periods = cals.length ? await tx.select().from(academicPeriods).orderBy(asc(academicPeriods.startsOn)) : [];
    return cals.map((c) => ({ ...c, periods: periods.filter((p) => p.calendarId === c.id) }));
  });
}
