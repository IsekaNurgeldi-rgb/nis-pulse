import { describe, expect, it } from "vitest";
import { detectIntent, detectRange } from "@/lib/ai/local-intent";

describe("free Pulse helper intents", () => {
  it.each([
    ["Что у меня на этой неделе?", "schedule"],
    ["расписание на завтра", "schedule"],
    ["ертеңгі сабақ кестесі", "schedule"],
    ["Как у меня с оценками в этой четверти?", "grades"],
    ["менің бағаларым", "grades"],
    ["ближайшие СОР и СОЧ", "assessments"],
    ["когда бжб", "assessments"],
    ["Составь план подготовки к ближайшему СОЧ", "plan"],
    ["что задали на дом? домашка", "tasks"],
    ["запомни: хочу 5 по физике", "remember"],
    ["есте сақта: физикадан 5", "remember"],
    ["привет", "help"],
    ["теорема Пифагора", "search"],
    ["история Казахстана", "search"],
  ])("%s → %s", (text, intent) => expect(detectIntent(text)).toBe(intent));

  it("explain mode searches the knowledge base", () => expect(detectIntent("дроби", "explain")).toBe("search"));

  it("finds the day", () => {
    const today = "2026-12-14"; // Monday
    expect(detectRange("что завтра", today)).toEqual({ from: "2026-12-15", to: "2026-12-15", single: true });
    expect(detectRange("что в пятницу", today)).toEqual({ from: "2026-12-18", to: "2026-12-18", single: true });
    expect(detectRange("бүгін", today)).toEqual({ from: today, to: today, single: true });
    expect(detectRange("на неделе", today)).toEqual({ from: today, to: "2026-12-20", single: false });
  });
});
