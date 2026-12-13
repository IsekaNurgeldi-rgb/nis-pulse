import { describe, expect, it } from "vitest";
import { countdown } from "@/lib/countdown";

const tz = "Asia/Almaty"; // UTC+5
const at = (iso: string) => new Date(iso);

describe("countdown", () => {
  it("several days with a time: days + hours, calm/soon colours", () => {
    const c = countdown(at("2026-12-12T05:00:00Z"), { date: "2026-12-20", startsAt: "09:00:00" }, tz); // 10:00 local → 20 Dec 09:00
    expect(c).toMatchObject({ format: "dh", days: 7, hours: 23, tone: "calm" });
    expect(countdown(at("2026-12-15T05:00:00Z"), { date: "2026-12-20", startsAt: "09:00" }, tz)).toMatchObject({ days: 4, hours: 23, tone: "soon" });
    
  });

  it("less than a day with a time: hours + minutes, red accent", () => {
    const c = countdown(at("2026-12-12T03:30:00Z"), { date: "2026-12-12", startsAt: "10:15" }, tz); // 08:30 local
    expect(c).toMatchObject({ format: "hm", hours: 1, minutes: 45, tone: "imminent" });
  });

  it("1–3 days is orange", () => {
    expect(countdown(at("2026-12-12T04:00:00Z"), { date: "2026-12-14", startsAt: "09:00" }, tz).tone).toBe("near");
  });

  it("without a time: calendar days only, never invents hours", () => {
    const c = countdown(at("2026-12-12T18:00:00Z"), { date: "2026-12-16", startsAt: null }, tz); // 23:00 local on the 12th
    expect(c).toMatchObject({ format: "days", days: 4, hours: 0, minutes: 0, ms: null, tone: "soon" });
    expect(countdown(at("2026-12-16T03:00:00Z"), { date: "2026-12-16", startsAt: null }, tz)).toMatchObject({ format: "today", tone: "imminent" });
  });

  it("running for 90 minutes after the start, then done (grey)", () => {
    expect(countdown(at("2026-12-12T04:30:00Z"), { date: "2026-12-12", startsAt: "09:00" }, tz).tone).toBe("running");
    expect(countdown(at("2026-12-12T05:31:00Z"), { date: "2026-12-12", startsAt: "09:00" }, tz).tone).toBe("done");
    expect(countdown(at("2026-12-13T05:00:00Z"), { date: "2026-12-12", startsAt: null }, tz).tone).toBe("done");
  });

  it("a moved date changes the countdown", () => {
    const now = at("2026-12-12T05:00:00Z");
    expect(countdown(now, { date: "2026-12-14", startsAt: null }, tz).days).toBe(2);
    expect(countdown(now, { date: "2026-12-18", startsAt: null }, tz).days).toBe(6);
  });
});
