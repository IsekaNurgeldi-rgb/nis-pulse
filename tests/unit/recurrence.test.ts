import { describe, expect, it } from "vitest";
import { nextReminderTime, occurrences } from "@/lib/recurrence";

describe("recurrence", () => {
  it("expands weekly events inside a window", () => {
    expect(occurrences("2026-12-01", "weekly", "2026-12-10", "2026-12-31")).toEqual(["2026-12-15", "2026-12-22", "2026-12-29"]);
    expect(occurrences("2026-12-01", "none", "2026-12-10", "2026-12-31")).toEqual([]);
    expect(occurrences("2026-12-30", "daily", "2026-12-29", "2027-01-02", "2027-01-01")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });
  it("skips months without the day for monthly events", () => {
    expect(occurrences("2027-01-31", "monthly", "2027-01-01", "2027-04-30")).toEqual(["2027-01-31", "2027-03-31"]);
  });
  it("finds the next reminder time after now", () => {
    const at = new Date("2026-12-01T12:30:00Z");
    expect(nextReminderTime(at, "weekly", new Date("2026-12-10T00:00:00Z"))!.toISOString()).toBe("2026-12-15T12:30:00.000Z");
    expect(nextReminderTime(at, "none", new Date())).toBeNull();
  });
});

import { zonedToUtc } from "@/lib/time-zone";
describe("time zones", () => {
  it("converts local wall time to UTC", () => {
    expect(zonedToUtc("2026-12-15", "18:00", "Asia/Almaty").toISOString()).toBe("2026-12-15T13:00:00.000Z");
    expect(zonedToUtc("2026-12-15", "00:30", "Asia/Aqtobe").toISOString()).toBe("2026-12-14T19:30:00.000Z");
  });
});
