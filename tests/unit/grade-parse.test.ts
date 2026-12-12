import { describe, expect, it } from "vitest";
import { matchSubjectName, parseGradesText, parseScore, type SubjectNames } from "@/lib/grades/parse";

const subjects: SubjectNames[] = [
  { id: "math", code: "math", aliases: ["математика"], names: ["Математика", "Математика", "Mathematics"] },
  { id: "alg", code: "algebra", aliases: [], names: ["Алгебра", "Алгебра", "Algebra"] },
  { id: "phys", code: "physics", aliases: ["физика"], names: ["Физика", "Физика", "Physics"] },
  { id: "kaz", code: "kazakh_lit", aliases: [], names: ["Казахская литература", "Қазақ әдебиеті", "Kazakh literature"] },
];

describe("parseScore", () => {
  it("reads common score formats", () => {
    expect(parseScore("17/20")).toEqual({ score: 17, maxScore: 20 });
    expect(parseScore("17,5 из 20")).toEqual({ score: 17.5, maxScore: 20 });
    expect(parseScore("8 of 10")).toEqual({ score: 8, maxScore: 10 });
    expect(parseScore(" 12 ")).toEqual({ score: 12, maxScore: null });
    expect(parseScore("abc")).toBeNull();
    expect(parseScore("")).toBeNull();
  });
});

describe("matchSubjectName", () => {
  it("matches exact, prefix and other-language names", () => {
    expect(matchSubjectName("Физика", subjects)).toBe("phys");
    expect(matchSubjectName("матем", subjects)).toBe("math");
    expect(matchSubjectName("Physics", subjects)).toBe("phys");
    expect(matchSubjectName("Қазақ әдебиеті", subjects)).toBe("kaz");
    expect(matchSubjectName("xy", subjects)).toBeNull();
    expect(matchSubjectName("биология", subjects)).toBeNull();
  });
});

describe("parseGradesText", () => {
  it("reads one grade per line", () => {
    const rows = parseGradesText("Математика СОР 17/20 12.11.2026\nФизика СОЧ 25 из 30", subjects);
    expect(rows).toEqual([
      { subjectId: "math", subjectText: "Математика", kind: "sor", score: 17, maxScore: 20, date: "2026-11-12", title: null },
      { subjectId: "phys", subjectText: "Физика", kind: "soch", score: 25, maxScore: 30, date: null, title: null },
    ]);
  });

  it("uses a subject header for the lines below and skips formative marks", () => {
    const rows = parseGradesText("Алгебра\nБЖБ 1 — 8/10\nФО 9/10\nТЖБ 18/20", subjects);
    expect(rows.map((r) => [r.subjectId, r.kind, r.score, r.maxScore])).toEqual([
      ["alg", "sor", 8, 10],
      ["alg", "soch", 18, 20],
    ]);
  });

  it("drops impossible scores", () => {
    expect(parseGradesText("Физика СОР 12/10", subjects)).toEqual([]);
  });
});

describe("parseGradesText numbering", () => {
  it("ignores assessment numbers next to the subject", () => {
    const [r] = parseGradesText("Физика БЖБ 2 — 14/15", subjects);
    expect([r.subjectId, r.subjectText, r.score]).toEqual(["phys", "Физика", 14]);
  });
});
