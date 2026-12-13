import { describe, expect, it } from "vitest";
import { ADULT_SECONDS, focusedSeconds, growthFraction, stageOf } from "@/lib/focus";

describe("focus garden rules", () => {
  it("counts focused time from timestamps minus pauses", () => {
    const start = new Date("2026-12-12T10:00:00Z");
    expect(focusedSeconds({ startedAt: start, pausedAt: null, pausedSeconds: 120 }, new Date("2026-12-12T10:25:00Z"))).toBe(1380);
    expect(focusedSeconds({ startedAt: start, pausedAt: new Date("2026-12-12T10:20:00Z"), pausedSeconds: 0 }, new Date("2026-12-12T10:30:00Z"))).toBe(1200);
  });
  it("grows monotonically to a full tree and walks through all six stages", () => {
    expect(growthFraction(0)).toBe(0);
    expect(growthFraction(ADULT_SECONDS)).toBe(1);
    expect(growthFraction(ADULT_SECONDS * 3)).toBe(1);
    const stages = Array.from({ length: 101 }, (_, i) => stageOf(growthFraction((ADULT_SECONDS * i) / 100)));
    expect(new Set(stages)).toEqual(new Set([1, 2, 3, 4, 5, 6]));
    for (let i = 1; i < stages.length; i++) expect(stages[i]).toBeGreaterThanOrEqual(stages[i - 1]);
  });
});

import { buildSkeleton, leafScale, placeSkeleton } from "@/features/focus/tree-model";
describe("procedural tree", () => {
  it("changes geometry between stages, not just scale", () => {
    for (const species of ["oak", "sakura", "spruce"] as const) {
      const sk = buildSkeleton(species);
      const count = (g: number) => placeSkeleton(sk, g).filter((p) => p.visible).length;
      const leaves = (g: number) => sk.leaves.filter((l) => leafScale(l, g) > 0.01).length;
      expect(count(0.02)).toBeLessThan(count(0.5));
      expect(count(0.5)).toBeLessThan(count(1));
      expect(leaves(0.02)).toBeGreaterThan(0);
      expect(leaves(1)).toBeGreaterThan(leaves(0.3));
      // Seed leaves exist only early.
      expect(sk.leaves.filter((l) => l.kind === "cotyledon" && leafScale(l, 1) > 0)).toHaveLength(0);
    }
  });
});
