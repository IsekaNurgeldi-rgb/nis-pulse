import { describe, expect, it } from "vitest";
import { mergeAssessments, mergeLessons } from "@/lib/schedule/merge";

const L = (id: string, weekday: number, period: number, startsAt = "08:00") => ({ id, weekday, period, startsAt });
const A = (id: string, date: string) => ({ id, date, startsAt: null });

describe("mergeLessons", () => {
  it("replaces, hides and adds slots without touching others", () => {
    const cls = [L("c1", 1, 1), L("c2", 1, 2, "09:00"), L("c3", 2, 1)];
    const out = mergeLessons(cls, [
      { weekday: 1, period: 2, hidden: false, lesson: L("p2", 1, 2, "09:00") },
      { weekday: 2, period: 1, hidden: true, lesson: null },
      { weekday: 3, period: 4, hidden: false, lesson: L("p4", 3, 4, "11:00") },
    ]);
    expect(out.map((l) => l.id)).toEqual(["c1", "p2", "p4"]);
  });

  it("works with no class schedule at all", () => {
    expect(mergeLessons([], [{ weekday: 5, period: 1, hidden: false, lesson: L("p", 5, 1) }]).map((l) => l.id)).toEqual(["p"]);
  });
});

describe("mergeAssessments", () => {
  it("overrides and hides class items, keeps order by date", () => {
    const cls = [A("c1", "2026-12-20"), A("c2", "2026-12-15")];
    const out = mergeAssessments(cls, [
      { overridesId: "c1", hidden: false, item: A("p1", "2026-12-10") },
      { overridesId: "c2", hidden: true, item: A("p2", "2026-12-15") },
      { overridesId: null, hidden: false, item: A("p3", "2026-12-30") },
    ]);
    expect(out.map((a) => a.id)).toEqual(["p1", "p3"]);
  });
});
