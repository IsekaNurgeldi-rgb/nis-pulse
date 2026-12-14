import { describe, expect, it } from "vitest";
import { academicStatus, isSchoolDay, publicHolidaysFor, schoolWeekOf, validateCalendar, type CalendarData } from "@/lib/academic-calendar";

// Test calendar (made-up dates for the tests only).
const cal: CalendarData = {
  academicYear: 2026,
  status: "unconfirmed",
  source: null,
  schoolDaysPerWeek: 5,
  periods: [
    { kind: "quarter", quarter: 1, startsOn: "2026-09-01", endsOn: "2026-10-23", title: null },
    { kind: "holiday", quarter: null, startsOn: "2026-10-24", endsOn: "2026-11-01", title: "Осенние каникулы" },
    { kind: "quarter", quarter: 2, startsOn: "2026-11-02", endsOn: "2026-12-26", title: null },
    { kind: "day_off", quarter: null, startsOn: "2026-12-16", endsOn: "2026-12-16", title: "День Независимости" },
    { kind: "workday", quarter: null, startsOn: "2026-12-19", endsOn: "2026-12-19", title: "Перенос" },
    { kind: "holiday", quarter: null, startsOn: "2026-12-27", endsOn: "2027-01-07", title: "Зимние каникулы" },
    { kind: "quarter", quarter: 3, startsOn: "2027-01-08", endsOn: "2027-03-19", title: null },
  ],
};

describe("academic calendar", () => {
  it("is unconfigured without quarters, never guesses", () => {
    expect(academicStatus(null, "2026-12-12")).toEqual({ state: "unconfigured" });
    expect(academicStatus({ ...cal, periods: [] }, "2026-12-12").state).toBe("unconfigured");
  });

  it("counts school weeks, not calendar weeks (holiday week skipped)", () => {
    // Week of 2 Nov is the first week after a holiday week: 8 weeks in Q1 + 1.
    expect(schoolWeekOf(cal, "2026-09-01")).toBe(1);
    expect(schoolWeekOf(cal, "2026-10-23")).toBe(8);
    expect(schoolWeekOf(cal, "2026-11-02")).toBe(9);
  });

  it("switches week on Monday", () => {
    const fri = academicStatus(cal, "2026-11-06");
    const mon = academicStatus(cal, "2026-11-09");
    expect(fri.state === "school_day" && fri.yearWeek).toBe(9);
    expect(mon.state === "school_day" && mon.yearWeek).toBe(10);
    expect(mon.state === "school_day" && mon.quarterWeek).toBe(2);
  });

  it("weekend shows the next school day", () => {
    const s = academicStatus(cal, "2026-11-07");
    expect(s.state).toBe("weekend");
    if (s.state === "weekend") expect(s.nextSchoolDay).toBe("2026-11-09");
  });

  it("public holiday is not a school day; a transferred Saturday is", () => {
    expect(isSchoolDay(cal, "2026-12-16")).toBe(false);
    expect(isSchoolDay(cal, "2026-12-19")).toBe(true);
    const s = academicStatus(cal, "2026-12-16");
    expect(s.state).toBe("day_off");
    if (s.state === "day_off") expect(s.dayOffTitle).toBe("День Независимости");
  });

  it("holiday start: counts days to the next quarter", () => {
    const s = academicStatus(cal, "2026-12-27");
    expect(s.state).toBe("holiday");
    if (s.state === "holiday") {
      expect(s.title).toBe("Зимние каникулы");
      expect(s.nextQuarter).toEqual({ quarter: 3, startsOn: "2027-01-08" });
      expect(s.daysUntilNextQuarter).toBe(12);
    }
  });

  it("new quarter: first day is week 1 of the quarter", () => {
    const s = academicStatus(cal, "2027-01-08");
    expect(s.state).toBe("school_day");
    if (s.state === "school_day") {
      expect(s.quarter).toBe(3);
      expect(s.quarterWeek).toBe(1);
      expect(s.nextHoliday).toBeNull();
    }
  });

  it("weeks and school days left in the quarter", () => {
    const s = academicStatus(cal, "2026-12-14");
    if (s.state !== "school_day") throw new Error(s.state);
    // 14,15,17,18 Dec + Saturday 19 (transfer) + 21–25 Dec = 10 days (16th is off).
    expect(s.schoolDaysLeft).toBe(10);
    expect(s.weeksLeftInQuarter).toBe(1);
    expect(s.nextHoliday?.title).toBe("Зимние каникулы");
    expect(s.nextHoliday?.inDays).toBe(13);
    expect(s.unconfirmed).toBe(true);
  });

  it("before the year and summer", () => {
    expect(academicStatus(cal, "2026-08-20").state).toBe("before_year");
    expect(academicStatus(cal, "2027-06-10").state).toBe("summer");
  });

  it("validates admin input", () => {
    expect(validateCalendar(2026, cal.periods)).toEqual([]);
    expect(validateCalendar(2026, [...cal.periods, { kind: "quarter", quarter: 1, startsOn: "2027-03-20", endsOn: "2027-05-25", title: null }])).toContain("duplicate_quarter");
    expect(validateCalendar(2026, [{ kind: "quarter", quarter: 1, startsOn: "2025-09-01", endsOn: "2025-10-01", title: null }])).toContain("outside_year");
  });

  it("offers only fixed-date public holidays inside the school year", () => {
    const h = publicHolidaysFor(2026);
    expect(h.find((x) => x.title === "Наурыз мейрамы")).toMatchObject({ startsOn: "2027-03-21", endsOn: "2027-03-23" });
    expect(h.some((x) => x.startsOn.startsWith("2027-07"))).toBe(false);
  });
});

describe("default 2026–27 calendar (general KZ school calendar)", async () => {
  const { PERIODS, YEAR } = await import("@/db/seed-calendar");
  const { academicStatus, publicHolidaysFor, validateCalendar } = await import("@/lib/academic-calendar");
  const periods = [...PERIODS, ...publicHolidaysFor(YEAR)];
  const cal = { academicYear: YEAR, status: "unconfirmed" as const, source: null, schoolDaysPerWeek: 5, periods };

  it("is valid and matches the official quarter lengths (8/8/10/8 weeks)", () => {
    expect(validateCalendar(YEAR, periods)).toEqual([]);
    const weeks = PERIODS.filter((p) => p.kind === "quarter").map((q) => Math.round((Date.parse(q.endsOn) - Date.parse(q.startsOn) + 864e5) / (7 * 864e5)));
    expect(weeks).toEqual([8, 8, 10, 8]);
  });

  it("puts 14 Dec 2026 in the 2nd quarter and winter holidays on 28 Dec", () => {
    const s = academicStatus(cal, "2026-12-14");
    expect(s.state).toBe("school_day");
    expect("quarter" in s && s.quarter).toBe(2);
    expect(academicStatus(cal, "2026-12-29").state).toBe("holiday");
  });
});
