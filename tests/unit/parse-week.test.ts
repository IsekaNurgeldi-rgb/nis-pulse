import { describe, expect, it } from "vitest";
import type { SubjectNames } from "@/lib/grades/parse";
import { parseWeekText } from "@/lib/schedule/parse-week";

const subjects: SubjectNames[] = [
  { id: "math", code: "math", aliases: [], names: ["Математика", "Математика", "Mathematics"] },
  { id: "phys", code: "physics", aliases: [], names: ["Физика", "Физика", "Physics"] },
  { id: "chem", code: "chemistry", aliases: [], names: ["Химия", "Химия", "Chemistry"] },
  { id: "eng", code: "english", aliases: [], names: ["Английский язык", "Ағылшын тілі", "English"] },
];
const brief = (t: string) => parseWeekText(t, subjects).map((l) => [l.weekday, l.period, l.startsAt, l.subjectId, l.room]);

describe("parseWeekText", () => {
  it("reads day headers with lesson lines and fills times from bells", () => {
    expect(brief("Понедельник\nМатематика\nФизика каб. 204\n\nВторник\n1. 08:00-08:40 Химия\n3. Английский язык 310")).toEqual([
      [1, 1, "08:00", "math", ""],
      [1, 2, "08:50", "phys", "204"],
      [2, 1, "08:00", "chem", ""],
      [2, 3, "09:45", "eng", "310"],
    ]);
  });

  it("reads one line per day", () => {
    expect(brief("Пн: Математика, Физика\nСр — Химия, Математика")).toEqual([
      [1, 1, "08:00", "math", ""],
      [1, 2, "08:50", "phys", ""],
      [3, 1, "08:00", "chem", ""],
      [3, 2, "08:50", "math", ""],
    ]);
  });

  it("reads a spreadsheet with weekdays as columns", () => {
    const table = "№\tПн\tВт\n1\tМатематика\tФизика\n2\tХимия\t\n3\t\tEnglish";
    expect(brief(table)).toEqual([
      [1, 1, "08:00", "math", ""],
      [1, 2, "08:50", "chem", ""],
      [2, 1, "08:00", "phys", ""],
      [2, 3, "09:45", "eng", ""],
    ]);
  });

  it("keeps unknown subjects for the student to pick", () => {
    const [l] = parseWeekText("Пн: Робототехника", subjects);
    expect(l).toMatchObject({ weekday: 1, subjectId: null, subjectText: "Робототехника" });
  });
});
