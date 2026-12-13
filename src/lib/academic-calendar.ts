/**
 * Academic calendar maths on plain "YYYY-MM-DD" dates in the school's time zone.
 * No dates are built in: every quarter, holiday and transfer comes from the
 * admin-configured calendar. Week numbers count school weeks, never ISO weeks.
 */
import { addDays, daysBetween, startOfWeek, weekdayOf } from "./dates";

export type PeriodKind = "quarter" | "holiday" | "day_off" | "workday";
export type CalendarPeriod = { kind: PeriodKind; quarter: number | null; startsOn: string; endsOn: string; title: string | null };
export type CalendarData = {
  academicYear: number;
  status: "unconfirmed" | "confirmed";
  source: string | null;
  schoolDaysPerWeek: number;
  periods: CalendarPeriod[];
};

export type NextHoliday = { startsOn: string; endsOn: string; title: string | null; inDays: number };

export type AcademicStatus =
  | { state: "unconfigured" }
  | {
      state: "school_day" | "weekend" | "day_off";
      quarter: number;
      /** School week of the academic year (weeks without any school day are skipped). */
      yearWeek: number;
      quarterWeek: number;
      quarterWeeks: number;
      weeksLeftInQuarter: number;
      /** School days from today (inclusive) to the end of the quarter. */
      schoolDaysLeft: number;
      quarterEndsOn: string;
      nextSchoolDay: string | null;
      nextHoliday: NextHoliday | null;
      dayOffTitle: string | null;
      unconfirmed: boolean;
    }
  | {
      state: "holiday" | "before_year" | "summer";
      title: string | null;
      nextQuarter: { quarter: number; startsOn: string } | null;
      daysUntilNextQuarter: number | null;
      nextSchoolDay: string | null;
      unconfirmed: boolean;
    };

const inRange = (d: string, p: { startsOn: string; endsOn: string }) => d >= p.startsOn && d <= p.endsOn;

export function quarters(cal: CalendarData) {
  return cal.periods.filter((p) => p.kind === "quarter").sort((a, b) => a.startsOn.localeCompare(b.startsOn));
}

export function quarterOn(cal: CalendarData, day: string) {
  return quarters(cal).find((q) => inRange(day, q)) ?? null;
}

/** A school day: inside a quarter, not a holiday or day off, and a weekday (or a transferred workday). */
export function isSchoolDay(cal: CalendarData, day: string): boolean {
  if (!quarterOn(cal, day)) return false;
  const marks = cal.periods.filter((p) => p.kind !== "quarter" && inRange(day, p));
  if (marks.some((p) => p.kind === "holiday" || p.kind === "day_off")) return false;
  if (marks.some((p) => p.kind === "workday")) return true;
  return weekdayOf(day) <= cal.schoolDaysPerWeek;
}

function schoolWeeks(cal: CalendarData, from: string, to: string): string[] {
  const weeks = new Set<string>();
  for (let d = from; d <= to; d = addDays(d, 1)) if (isSchoolDay(cal, d)) weeks.add(startOfWeek(d));
  return [...weeks].sort();
}

export function nextSchoolDayAfter(cal: CalendarData, day: string, limit = 120): string | null {
  for (let i = 1, d = addDays(day, 1); i <= limit; i++, d = addDays(d, 1)) if (isSchoolDay(cal, d)) return d;
  return null;
}

/** School-week number of a date (the week it falls in), or null outside quarters. */
export function schoolWeekOf(cal: CalendarData, day: string): number | null {
  const qs = quarters(cal);
  if (!qs.length || !quarterOn(cal, day)) return null;
  const weeks = schoolWeeks(cal, qs[0].startsOn, addDays(startOfWeek(day), 6));
  const idx = weeks.indexOf(startOfWeek(day));
  return idx === -1 ? null : idx + 1;
}

export function academicStatus(cal: CalendarData | null, today: string): AcademicStatus {
  const qs = cal ? quarters(cal) : [];
  if (!cal || qs.length === 0) return { state: "unconfigured" };
  const unconfirmed = cal.status !== "confirmed";
  const q = quarterOn(cal, today);
  const holiday = cal.periods.find((p) => p.kind === "holiday" && inRange(today, p));

  if (!q || holiday) {
    const next = qs.find((x) => x.startsOn > today) ?? null;
    const nextSchool = nextSchoolDayAfter(cal, today, 200);
    const state = holiday ? "holiday" : today < qs[0].startsOn ? "before_year" : today > qs[qs.length - 1].endsOn ? "summer" : "holiday";
    // A holiday inside a quarter counts down to the next school day, a break between quarters to the next quarter.
    const target = q ? nextSchool : (next?.startsOn ?? null);
    return {
      state,
      title: holiday?.title ?? null,
      nextQuarter: next ? { quarter: next.quarter!, startsOn: next.startsOn } : null,
      daysUntilNextQuarter: target ? daysBetween(today, target) : null,
      nextSchoolDay: nextSchool,
      unconfirmed,
    };
  }

  const firstWeekEnd = addDays(startOfWeek(today), 6);
  const yearWeeks = schoolWeeks(cal, qs[0].startsOn, firstWeekEnd);
  const qWeeksAll = schoolWeeks(cal, q.startsOn, q.endsOn);
  const thisWeek = startOfWeek(today);
  const quarterWeek = Math.max(1, qWeeksAll.filter((w) => w <= thisWeek).length);
  let schoolDaysLeft = 0;
  for (let d = today; d <= q.endsOn; d = addDays(d, 1)) if (isSchoolDay(cal, d)) schoolDaysLeft++;
  const nh = cal.periods
    .filter((p) => p.kind === "holiday" && p.startsOn > today)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
  const dayOff = cal.periods.find((p) => p.kind === "day_off" && inRange(today, p));
  const school = isSchoolDay(cal, today);
  return {
    state: school ? "school_day" : dayOff ? "day_off" : "weekend",
    quarter: q.quarter!,
    yearWeek: Math.max(1, yearWeeks.filter((w) => w <= thisWeek).length),
    quarterWeek,
    quarterWeeks: qWeeksAll.length,
    weeksLeftInQuarter: Math.max(0, qWeeksAll.length - quarterWeek),
    schoolDaysLeft,
    quarterEndsOn: q.endsOn,
    nextSchoolDay: school ? today : nextSchoolDayAfter(cal, today),
    nextHoliday: nh ? { startsOn: nh.startsOn, endsOn: nh.endsOn, title: nh.title, inDays: daysBetween(today, nh.startsOn) } : null,
    dayOffTitle: dayOff?.title ?? null,
    unconfirmed,
  };
}

export type CalendarIssue = "no_quarters" | "duplicate_quarter" | "quarter_order" | "outside_year" | "overlap";

/** Checks an admin's calendar before it is saved. */
export function validateCalendar(academicYear: number, periods: CalendarPeriod[]): CalendarIssue[] {
  const issues = new Set<CalendarIssue>();
  const qs = periods.filter((p) => p.kind === "quarter").sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const yearFrom = `${academicYear}-07-01`;
  const yearTo = `${academicYear + 1}-07-31`;
  for (const p of periods) if (p.startsOn < yearFrom || p.endsOn > yearTo) issues.add("outside_year");
  const nums = qs.map((q) => q.quarter);
  if (new Set(nums).size !== nums.length) issues.add("duplicate_quarter");
  for (let i = 1; i < qs.length; i++) {
    if (qs[i].startsOn <= qs[i - 1].endsOn) issues.add("overlap");
    if ((qs[i].quarter ?? 0) <= (qs[i - 1].quarter ?? 0)) issues.add("quarter_order");
  }
  return [...issues];
}

/**
 * Fixed-date public holidays of Kazakhstan (Law "On holidays in the Republic of Kazakhstan").
 * Offered to admins as a starting point; transfers and moving religious holidays
 * (Kurban ait) change every year and must be added from the government decree.
 */
export const FIXED_PUBLIC_HOLIDAYS: { md: string; days: number; title: string }[] = [
  { md: "01-01", days: 2, title: "Новый год" },
  { md: "01-07", days: 1, title: "Православное Рождество" },
  { md: "03-08", days: 1, title: "Международный женский день" },
  { md: "03-21", days: 3, title: "Наурыз мейрамы" },
  { md: "05-01", days: 1, title: "Праздник единства народа Казахстана" },
  { md: "05-07", days: 1, title: "День защитника Отечества" },
  { md: "05-09", days: 1, title: "День Победы" },
  { md: "07-06", days: 1, title: "День столицы" },
  { md: "08-30", days: 1, title: "День Конституции" },
  { md: "10-25", days: 1, title: "День Республики" },
  { md: "12-16", days: 1, title: "День Независимости" },
];

/** The fixed public holidays that fall inside an academic year (Sep–May). */
export function publicHolidaysFor(academicYear: number): CalendarPeriod[] {
  return FIXED_PUBLIC_HOLIDAYS.map((h) => {
    const year = Number(h.md.slice(0, 2)) >= 8 ? academicYear : academicYear + 1;
    const startsOn = `${year}-${h.md}`;
    return { kind: "day_off" as const, quarter: null, startsOn, endsOn: addDays(startsOn, h.days - 1), title: h.title };
  }).filter((p) => p.startsOn >= `${academicYear}-09-01` && p.startsOn <= `${academicYear + 1}-05-31`);
}
