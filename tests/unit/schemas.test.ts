import { describe, expect, it } from "vitest";
import { onboardingSchema, schoolClassSchema } from "@/features/onboarding/schema";
import { academicYearStart } from "@/lib/academic-year";
import { dayPart, hourIn } from "@/lib/time";

const valid = {
  name: "Алия",
  uiLocale: "ru",
  materialsLocale: "en",
  cityId: "0192a1b2-0000-7000-8000-000000000001",
  schoolId: "0192a1b2-0000-7000-8000-000000000002",
  grade: 10,
  letter: "a",
  goals: [],
  acceptTerms: true,
  ageGroup: "minor",
  parentalConsent: true,
  aiConsent: false,
} as const;

describe("onboarding schema", () => {
  it("accepts a complete form and uppercases the letter", () => {
    const r = onboardingSchema.parse(valid);
    expect(r.letter).toBe("A");
  });
  it("requires parental consent under 18", () => {
    expect(onboardingSchema.safeParse({ ...valid, parentalConsent: false }).success).toBe(false);
    expect(onboardingSchema.safeParse({ ...valid, ageGroup: "adult", parentalConsent: false }).success).toBe(true);
  });
  it("requires accepting the terms", () => {
    expect(onboardingSchema.safeParse({ ...valid, acceptTerms: false }).success).toBe(false);
  });
  it("limits goals to five", () => {
    expect(onboardingSchema.safeParse({ ...valid, goals: ["1", "2", "3", "4", "5", "6"] }).success).toBe(false);
  });
});

describe("class letter", () => {
  const parse = (letter: string) => schoolClassSchema.safeParse({ ...valid, letter }).success;
  it("accepts Latin, Cyrillic and Kazakh letters", () => {
    expect(parse("B")).toBe(true);
    expect(parse("ә")).toBe(true);
    expect(parse("АБ")).toBe(true);
  });
  it("rejects digits, symbols and long values", () => {
    expect(parse("1")).toBe(false);
    expect(parse("A-")).toBe(false);
    expect(parse("ABC")).toBe(false);
    expect(parse("")).toBe(false);
  });
});

describe("academic year", () => {
  it("starts the year in September and treats summer as the next year", () => {
    expect(academicYearStart(new Date("2026-12-12T10:00:00Z"))).toBe(2026);
    expect(academicYearStart(new Date("2027-03-01T10:00:00Z"))).toBe(2026);
    expect(academicYearStart(new Date("2027-05-31T10:00:00Z"))).toBe(2026);
    expect(academicYearStart(new Date("2027-07-15T10:00:00Z"))).toBe(2027);
  });
  it("uses Kazakhstan time at the boundary", () => {
    // 31 May 20:00 UTC is already 1 June 01:00 in UTC+5.
    expect(academicYearStart(new Date("2027-05-31T20:00:00Z"))).toBe(2027);
  });
});

describe("day part", () => {
  it("uses the city time zone", () => {
    expect(hourIn(new Date("2026-12-12T03:00:00Z"), "Asia/Almaty")).toBe(8);
    expect(dayPart(8)).toBe("morning");
    expect(dayPart(13)).toBe("day");
    expect(dayPart(20)).toBe("evening");
    expect(dayPart(2)).toBe("night");
  });
});
