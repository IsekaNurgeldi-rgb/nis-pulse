import { describe, expect, it } from "vitest";
import type { PracticeQuestion } from "@/db/schema/prepare";
import { gradeAnswers, parseNumber } from "@/lib/practice/grade";

const qs: PracticeQuestion[] = [
  { kind: "choice", topic: "Кинематика", prompt: "?", options: ["a", "b"], answer: 1, explanation: "" },
  { kind: "numeric", topic: "Динамика", prompt: "?", answer: 9.8, tolerance: 0.05, explanation: "" },
  { kind: "open", topic: "Динамика", prompt: "?", sample: "", explanation: "" },
];

describe("practice grading", () => {
  it("parses numbers with comma decimals", () => {
    expect(parseNumber(" 3,5 ")).toBe(3.5);
    expect(parseNumber("abc")).toBeNull();
  });
  it("grades choice and numeric, leaves open answers to self-check", () => {
    const r = gradeAnswers(qs, [1, "9,81", "text"]);
    expect(r).toMatchObject({ gradable: 2, correct: 2, weakTopics: [] });
    const w = gradeAnswers(qs, [0, "10", null]);
    expect(w.correct).toBe(0);
    expect(w.weakTopics).toEqual(["Кинематика", "Динамика"]);
  });
});
