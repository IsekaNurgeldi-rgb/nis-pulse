import { describe, expect, it } from "vitest";
import { markFromPercent, quarterResult, requiredSoch, roundHalfUp, yearMark } from "@/lib/grades/nis";

describe("NIS grading", () => {
  it("rounds and maps percent to marks at official borders", () => {
    expect(roundHalfUp(72.8)).toBe(73);
    expect(roundHalfUp(64.5)).toBe(65);
    expect([39, 40, 64, 65, 84, 85].map(markFromPercent)).toEqual([2, 3, 3, 4, 4, 5]);
  });
  it("computes the quarter as 50% СОР + 50% СОЧ", () => {
    const r = quarterResult([
      { kind: "sor", score: 8, maxScore: 10 },
      { kind: "sor", score: 6, maxScore: 10 },
      { kind: "soch", score: 20, maxScore: 25 },
    ])!;
    expect(r.exact).toBeCloseTo(75);
    expect(r).toMatchObject({ percent: 75, mark: 4 });
  });
  it("uses СОР only when the quarter has no СОЧ", () => {
    expect(quarterResult([{ kind: "sor", score: 17, maxScore: 20 }], true)).toMatchObject({ percent: 85, mark: 5, sorOnly: true });
    expect(quarterResult([])).toBeNull();
  });
  it("year mark is the rounded mean of quarter marks", () => {
    expect(yearMark([4, 3, 4, 3])).toBe(4);
    expect(yearMark([4, 3, 3, 3])).toBe(3);
  });
  it("finds the minimum СОЧ score for a target", () => {
    const sor = [{ kind: "sor" as const, score: 16, maxScore: 20 }]; // 80% → 40 points
    const r = requiredSoch(sor, 30, 5); // need 84.5 → soch ≥ 89% → 26.7 of 30
    expect(r.status).toBe("needs");
    if (r.status === "needs") {
      expect(quarterResult([...sor, { kind: "soch", score: r.score, maxScore: 30 }])!.mark).toBe(5);
      expect(quarterResult([...sor, { kind: "soch", score: r.score - 0.5, maxScore: 30 }])!.mark).toBe(4);
    }
    expect(requiredSoch([{ kind: "sor", score: 2, maxScore: 20 }], 30, 5).status).toBe("impossible");
    expect(requiredSoch([{ kind: "sor", score: 20, maxScore: 20 }], 30, 3).status).toBe("reached");
    expect(requiredSoch([], 30, 4).status).toBe("no_sor");
  });
});
