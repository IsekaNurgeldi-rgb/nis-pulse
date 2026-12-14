import { describe, expect, it } from "vitest";
import { detectAction, detectIntent, detectRange, extractWhen, matchTask } from "@/lib/ai/local-intent";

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
    ["теорема Пифагора", "help"],
    ["не могу сосредоточиться", "focus"],
  ])("%s → %s", (text, intent) => expect(detectIntent(text)).toBe(intent));

  it("modes win over words", () => {
    expect(detectIntent("дроби", "check")).toBe("check");
    expect(detectIntent("что сегодня", "focus")).toBe("focus");
  });

  it("finds the day", () => {
    const today = "2026-12-14"; // Monday
    expect(detectRange("что завтра", today)).toEqual({ from: "2026-12-15", to: "2026-12-15", single: true });
    expect(detectRange("что в пятницу", today)).toEqual({ from: "2026-12-18", to: "2026-12-18", single: true });
    expect(detectRange("бүгін", today)).toEqual({ from: today, to: today, single: true });
    expect(detectRange("на неделе", today)).toEqual({ from: today, to: "2026-12-20", single: false });
  });
});

describe("free Pulse helper actions", () => {
  const today = "2026-12-14"; // Monday

  it("adds a task with a due date", () => {
    expect(detectAction("добавь задачу: эссе по истории к пятнице", today)).toEqual({ type: "task", title: "Эссе по истории", date: "2026-12-18" });
    expect(detectAction("Добавь задачу купить тетради", today)).toEqual({ type: "task", title: "Купить тетради", date: null });
    expect(detectAction("add task: essay by 20.12", today)).toEqual({ type: "task", title: "Essay", date: "2026-12-20" });
  });

  it("writes to the diary with date and time", () => {
    expect(detectAction("запиши в дневник: кружок в среду в 16:00", today)).toEqual({ type: "diary", title: "Кружок", date: "2026-12-16", time: "16:00" });
    expect(detectAction("добавь в дневник олимпиада 5 января", today)).toEqual({ type: "diary", title: "Олимпиада", date: "2027-01-05", time: null });
  });

  it("sets a reminder", () => {
    expect(detectAction("напомни повторить формулы завтра в 19:00", today)).toEqual({ type: "reminder", title: "Повторить формулы", date: "2026-12-15", time: "19:00" });
    expect(detectAction("remind me to call mom at 18:30", today)).toEqual({ type: "reminder", title: "Call mom", date: null, time: "18:30" });
  });

  it("marks a task done", () => {
    expect(detectAction("сделал алгебру", today)).toEqual({ type: "done", query: "алгебру" });
    const tasks = [{ title: "Упражнения 5-9", subject: "Алгебра" }, { title: "Эссе", subject: "История" }];
    expect(matchTask("алгебру", tasks)).toBe(tasks[0]);
    expect(matchTask("химию", tasks)).toBeNull();
  });

  it("ignores questions and plain talk", () => {
    expect(detectAction("какие задачи на завтра?", today)).toBeNull();
    expect(detectAction("мои оценки", today)).toBeNull();
    expect(detectAction("расписание на завтра", today)).toBeNull();
  });

  it("same weekday means next week", () => expect(extractWhen("в понедельник", today).date).toBe("2026-12-21"));
});
