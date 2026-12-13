import { describe, expect, it } from "vitest";
import { readJournal } from "@/lib/connect/journal";
import { normalizeOcrText } from "@/lib/ocr/normalize";

const refs = [
  { id: "math", code: "MATH", aliases: ["матем"], names: ["Математика", "Mathematics"] },
  { id: "phys", code: "PHYS", aliases: [], names: ["Физика", "Physics"] },
  { id: "eng", code: "ENG", aliases: [], names: ["Английский язык", "English"] },
  { id: "kaz", code: "KAZ", aliases: [], names: ["Казахский язык", "Қазақ тілі"] },
  { id: "chem", code: "CHEM", aliases: [], names: ["Химия"] },
];

// Real Tesseract output (rus+eng+kaz, PSM 6) of a synthetic journal screenshot.
const OCR = `Журнал оценок 2 четверть

Предмет  Вид Балл Дата
Математика   СОР1 17/20 12.11.2026
Математика  СОЧ 24/30 20.12.2026
Физика    COP2 8/10 18.11.2026
Английский язык COP 1 14/15 05.11.2026
Қазақ тілі   БЖБ1 9/12 07.11.2026
Химия     ФО 5   01.11.2026`;

describe("on-device OCR → grades", () => {
  it("reads a table screenshot into СОР/СОЧ rows and skips ФО", () => {
    const rows = readJournal(normalizeOcrText(OCR), refs).entries;
    expect(rows.map((r) => [r.subjectId, r.kind, r.score, r.maxScore, r.date])).toEqual([
      ["math", "sor", 17, 20, "2026-11-12"],
      ["math", "soch", 24, 30, "2026-12-20"],
      ["phys", "sor", 8, 10, "2026-11-18"],
      ["eng", "sor", 14, 15, "2026-11-05"],
      ["kaz", "sor", 9, 12, "2026-11-07"],
    ]);
  });

  it("fixes typical OCR noise", () => {
    expect(normalizeOcrText("Физика C0Ч 1O/2O")).toBe("Физика СОЧ 10/20");
    expect(normalizeOcrText("Mатематика CO4 24 / 30")).toBe("Математика СОЧ 24/30");
    expect(normalizeOcrText("Физика | СОР 2 | 8 | 10")).toBe("Физика | СОР 2 8/10");
    // Not a score when the first number is above the second.
    expect(normalizeOcrText("СОР 2 | 18 | 10")).toBe("СОР 2 | 18 | 10");
    expect(normalizeOcrText("English SAU 7/8")).toBe("English SAU 7/8");
  });
});
