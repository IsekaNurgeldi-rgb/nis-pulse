import { describe, expect, it } from "vitest";
import { currentQuarterOf, DEMO_CLASS_LETTER, nextLessonDay } from "@/db/seed-demo";

describe("demo seed helpers", () => {
  it("puts the demo in its own class letter that passes the class check", () => {
    expect(DEMO_CLASS_LETTER).toMatch(/^[A-ZА-ЯЁӘҒҚҢӨҰҮҺІ]{1,2}$/);
  });
  it("finds the next school day with the subject, skipping weekends", () => {
    // 2026-12-12 is a Saturday; algebra is on Monday.
    expect(nextLessonDay("2026-12-12", "algebra")).toBe("2026-12-14");
    expect(nextLessonDay("2026-12-15", "geography")).toBe("2026-12-18");
  });
  it("maps months to NIS quarters", () => {
    expect(currentQuarterOf("2026-09-15")).toBe(1);
    expect(currentQuarterOf("2026-12-12")).toBe(2);
    expect(currentQuarterOf("2027-02-01")).toBe(3);
    expect(currentQuarterOf("2027-05-01")).toBe(4);
  });
});
