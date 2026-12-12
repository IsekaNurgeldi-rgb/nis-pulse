/**
 * Academic year in Kazakhstan runs from 1 September to the end of May.
 * Returns the calendar year the current academic year started in.
 * June to August belong to the upcoming year, so onboarding over the summer
 * puts the student into next year's class.
 */
export function academicYearStart(date: Date, timeZone = "Asia/Almaty"): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric" }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")!.value);
  const month = Number(parts.find((p) => p.type === "month")!.value);
  return month >= 6 ? year : year - 1;
}

export function formatAcademicYear(start: number): string {
  return `${start}–${start + 1}`;
}
