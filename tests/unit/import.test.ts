import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/import/csv";
import { normalizeClassLetter, parseAssessmentKind, parseClassLabel, parseDate, parseTime, parseTimeRange, parseWeekday } from "@/lib/import/normalize";
import { googleSheetCsvUrl, ImportFormatError, parseAssessmentsCsv, parseLessonsCsv } from "@/lib/import/schedule-import";
import { addDays, monthGrid, startOfWeek, weekdayOf } from "@/lib/dates";

const subjects = [
  { id: "math", code: "math", aliases: ["математика", "mathematics", "алгебра"] },
  { id: "phys", code: "physics", aliases: ["физика", "physics"] },
];

describe("normalize", () => {
  it("maps Cyrillic look-alike letters to Latin", () => {
    expect(normalizeClassLetter(" а ")).toBe("A");
    expect(parseClassLabel("10 «А»")).toEqual({ grade: 10, letter: "A" });
    expect(parseClassLabel("7-Ә")).toEqual({ grade: 7, letter: "Ә" });
    expect(parseClassLabel("13A")).toBeNull();
  });
  it("parses weekdays, times and dates", () => {
    expect(parseWeekday("Пн.")).toBe(1);
    expect(parseWeekday("жұма")).toBe(5);
    expect(parseWeekday("xyz")).toBeNull();
    expect(parseTime("8.05")).toBe("08:05");
    expect(parseTime("24:00")).toBeNull();
    expect(parseTimeRange("8:00–8:40")).toEqual(["08:00", "08:40"]);
    expect(parseDate("15.12.26")).toBe("2026-12-15");
    expect(parseDate("31.02.2026")).toBeNull();
    expect(parseAssessmentKind("БЖБ")).toBe("sor");
    expect(parseAssessmentKind("СОЧ")).toBe("soch");
  });
});

describe("csv", () => {
  it("handles quotes and semicolons", () => {
    expect(parseCsv('a;b\n"x;1";"say ""hi"""\n')).toEqual([["a", "b"], ["x;1", 'say "hi"']]);
  });
});

describe("lessons import", () => {
  it("parses good rows and sends bad rows to review", () => {
    const csv = "Класс,День,Урок,Начало,Конец,Предмет,Кабинет\n10А,Пн,1,08:00,08:40,Математика,204\n10A,Xx,2,08:50,09:30,Физика,\n10A,1,3,9:40,10:20,Химия,1\n";
    const r = parseLessonsCsv(csv, subjects);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ grade: 10, letter: "A", weekday: 1, period: 1, startsAt: "08:00", subjectId: "math" });
    expect(r.issues.map((i) => i.reason).sort()).toEqual(["bad_weekday", "unknown_subject"]);
  });
  it("rejects a file without required columns", () => {
    expect(() => parseLessonsCsv("foo,bar\n1,2\n", subjects)).toThrow(ImportFormatError);
  });
  it("flags two lessons in one slot", () => {
    const csv = "class,weekday,period,start,end,subject\n10A,1,1,08:00,08:40,math\n10A,1,1,08:00,08:40,physics\n";
    expect(parseLessonsCsv(csv, subjects).issues[0].reason).toBe("conflict");
  });
});

describe("assessments import", () => {
  it("parses the template format", () => {
    const csv = "class,type,subject,date,start,quarter,title,room\n10A,СОР,Физика,2026-12-18,09:00,2,Кинематика,311\n10A,СОЧ,Математика,24.12.2026,,2,,204\n";
    const r = parseAssessmentsCsv(csv, subjects);
    expect(r.issues).toEqual([]);
    expect(r.rows.map((a) => [a.kind, a.date])).toEqual([["sor", "2026-12-18"], ["soch", "2026-12-24"]]);
  });
});

describe("google sheets url", () => {
  it("builds an export url and refuses other hosts", () => {
    expect(googleSheetCsvUrl("https://docs.google.com/spreadsheets/d/abc123/edit#gid=42")).toContain("/spreadsheets/d/abc123/export?format=csv");
    expect(googleSheetCsvUrl("https://evil.example/spreadsheets/d/abc")).toBeNull();
  });
});

describe("dates", () => {
  it("does calendar math on plain dates", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdayOf("2026-12-14")).toBe(1);
    expect(startOfWeek("2026-12-17")).toBe("2026-12-14");
    expect(monthGrid("2026-12-12").length % 7).toBe(0);
  });
});
