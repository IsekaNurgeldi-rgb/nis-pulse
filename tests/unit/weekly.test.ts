import { describe, expect, it } from "vitest";
import { weeklyHints } from "@/lib/weekly";

const base = { subjects: [], overdue: 0, upcomingSoch: [], focusMinutes: { thisWeek: 0, lastWeek: 0 }, activity: 1 };

describe("weeklyHints", () => {
  it("is empty when nothing is wrong", () => expect(weeklyHints(base)).toEqual([]));
  it("flags below target, overdue, unprepared СОЧ and focus drop", () => {
    const h = weeklyHints({
      ...base,
      subjects: [{ name: "Физика", target: 5, current: { percent: 78, exact: 78, mark: 4, sorShare: null, sochShare: null, sorOnly: false } }],
      overdue: 2,
      upcomingSoch: [{ id: "a", subject: "Химия", date: "2026-12-20", prep: { total: 4, done: 1 } }, { id: "b", subject: "Био", date: "2026-12-21", prep: { total: 4, done: 3 } }],
      focusMinutes: { thisWeek: 20, lastWeek: 120 },
    });
    expect(h.map((x) => x.kind)).toEqual(["below_target", "overdue", "soch_unprepared", "focus_drop"]);
  });
  it("reports no activity", () => expect(weeklyHints({ ...base, activity: 0 })[0]?.kind).toBe("no_activity"));
});
