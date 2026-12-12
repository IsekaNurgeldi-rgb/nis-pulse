import { describe, expect, it } from "vitest";
import { masteryLevel, masteryScore, nextReviewOn } from "@/lib/mentor/mastery";
import { buildPlan } from "@/lib/mentor/planner";
import { recommend } from "@/lib/mentor/recommend";

describe("mastery", () => {
  it("needs evidence and is not decided by one answer", () => {
    expect(masteryScore({ practiceCorrect: 0, practiceTotal: 0, selfRating: null })).toBeNull();
    expect(masteryScore({ practiceCorrect: 1, practiceTotal: 1, selfRating: null })).toBeCloseTo(2 / 3);
    expect(masteryLevel(masteryScore({ practiceCorrect: 9, practiceTotal: 10, selfRating: 5 }))).toBe("confident");
    expect(masteryLevel(masteryScore({ practiceCorrect: 1, practiceTotal: 6, selfRating: 2 }))).toBe("needs_review");
  });
  it("spaces reviews by how well the topic is known", () => {
    expect(nextReviewOn("2026-12-12", 0.3)).toBe("2026-12-13");
    expect(nextReviewOn("2026-12-12", 0.95)).toBe("2026-12-19");
  });
});

describe("planner", () => {
  const base = { today: "2026-12-12", assessmentDate: "2026-12-17", dailyMinutes: 60 };

  it("asks for topics when there are none", () => {
    expect(buildPlan({ ...base, topics: [] })).toEqual({ items: [], needsTopics: true, dropped: 0 });
  });

  it("5 days: weak topics first, spaced repeats, last day light", () => {
    const plan = buildPlan({ ...base, topics: [
      { title: "Кровообращение", mastery: 0.9 },
      { title: "Иммунитет", mastery: 0.2 },
      { title: "Строение крови", mastery: 0.5 },
    ] });
    const days = [...new Set(plan.items.map((i) => i.day))];
    expect(days[0]).toBe("2026-12-12");
    expect(days.at(-1)).toBe("2026-12-16");
    expect(plan.items.every((i) => i.day < "2026-12-17")).toBe(true);
    const immunity = plan.items.filter((i) => i.topic === "Иммунитет");
    expect(immunity.map((i) => i.format)).toEqual(["learn", "practice", "recall"]);
    expect(immunity[0].priority).toBe("high");
    // Repeats are on different days.
    expect(new Set(immunity.map((i) => i.day)).size).toBe(3);
    const last = plan.items.filter((i) => i.day === "2026-12-16");
    expect(last.at(-1)?.format).toBe("rest");
    // Never more than the daily budget (plus the light last day).
    for (const d of days) expect(plan.items.filter((i) => i.day === d).reduce((a, i) => a + i.minutes, 0)).toBeLessThanOrEqual(60);
  });

  it("well-known topics need less; a diagnostic is suggested only without any evidence", () => {
    const known = buildPlan({ ...base, topics: [{ title: "A", mastery: 0.95 }] });
    expect(known.items.filter((i) => i.topic === "A" && i.format !== "rest")).toHaveLength(0);
    const unknown = buildPlan({ ...base, topics: [{ title: "A", mastery: null }, { title: "B", mastery: null }] });
    expect(unknown.items[0].format).toBe("test");
  });

  it("replanning after a diagnostic moves attention to the weak topic", () => {
    const before = buildPlan({ ...base, topics: [{ title: "A", mastery: null }, { title: "B", mastery: null }] });
    const after = buildPlan({ ...base, topics: [{ title: "A", mastery: 0.9 }, { title: "B", mastery: 0.2 }] });
    const count = (p: typeof before, t: string) => p.items.filter((i) => i.topic === t).length;
    expect(count(after, "B")).toBeGreaterThan(count(after, "A"));
    expect(count(after, "A")).toBeLessThan(count(before, "A"));
  });

  it("assessment today: only a short recall", () => {
    const p = buildPlan({ ...base, assessmentDate: "2026-12-12", topics: [{ title: "A", mastery: 0.2 }] });
    expect(p.items).toEqual([{ day: "2026-12-12", sortOrder: 0, topic: "A", format: "recall", priority: "high", minutes: 15 }]);
  });

  it("does not overload a tiny budget; drops extra repeats instead", () => {
    const p = buildPlan({ ...base, assessmentDate: "2026-12-14", dailyMinutes: 30, topics: Array.from({ length: 6 }, (_, i) => ({ title: `T${i}`, mastery: 0.1 })) });
    expect(p.dropped).toBeGreaterThan(0);
    for (const d of new Set(p.items.map((i) => i.day))) expect(p.items.filter((i) => i.day === d).reduce((a, i) => a + i.minutes, 0)).toBeLessThanOrEqual(30);
  });
});

describe("recommendations", () => {
  const a = { id: "a", href: "/prepare/a", subject: "Математика", kind: "soch" as const, date: "2026-12-15", topicsCount: 2, hasPlan: false };
  it("are built from real data only", () => {
    expect(recommend({ today: "2026-12-12", assessments: [], todayItems: [], mastery: [], tasksDueToday: 0, personalization: true })).toEqual([{ kind: "no_data", href: "/schedule", params: {} }]);
    const r = recommend({ today: "2026-12-12", assessments: [a], todayItems: [], mastery: [], tasksDueToday: 3, personalization: true });
    expect(r[0]).toMatchObject({ kind: "make_plan", params: { subject: "Математика", days: 3 } });
    expect(r[1]).toMatchObject({ kind: "busy_day", params: { count: 3 } });
  });
  it("today's plan item comes first and opens Focus Garden", () => {
    const r = recommend({ today: "2026-12-12", assessments: [{ ...a, hasPlan: true }], todayItems: [{ id: "i1", topic: "Вписанные углы", minutes: 25, format: "learn", assessment: a }], mastery: [], tasksDueToday: 0, personalization: true });
    expect(r[0]).toEqual({ kind: "plan_today", href: "/focus?item=i1", params: { subject: "Математика", kind: "soch", days: 3, topic: "Вписанные углы", minutes: 25, more: 0 } });
  });
  it("without personalization, does not use practice results", () => {
    const m = [{ topic: "X", subject: "Химия", practiceCorrect: 1, practiceTotal: 5, selfRating: null, nextReviewOn: "2026-12-10", updatedAt: "2026-12-11" }];
    expect(recommend({ today: "2026-12-12", assessments: [], todayItems: [], mastery: m, tasksDueToday: 0, personalization: true })[0].kind).toBe("review_due");
    expect(recommend({ today: "2026-12-12", assessments: [], todayItems: [], mastery: m, tasksDueToday: 0, personalization: false })[0].kind).toBe("no_data");
  });
});
