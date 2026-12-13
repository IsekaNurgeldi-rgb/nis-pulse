/** Cyrillic letters that look like Latin ones. Class letters are stored in Latin form. */
const HOMOGLYPHS: Record<string, string> = { А: "A", В: "B", С: "C", Е: "E", Н: "H", К: "K", М: "M", О: "O", Р: "P", Т: "T", Х: "X" };

export function normalizeClassLetter(letter: string): string {
  return letter
    .trim()
    .toUpperCase()
    .split("")
    .map((c) => HOMOGLYPHS[c] ?? c)
    .join("");
}

/** "10A", "10 А", "10-B", "10«Ә»" → { grade: 10, letter: "A" } */
export function parseClassLabel(value: string): { grade: number; letter: string } | null {
  const m = value
    .trim()
    .replace(/[«»"'“”\-\s]/g, "")
    .match(/^(\d{1,2})([A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]{1,2})$/);
  if (!m) return null;
  const grade = Number(m[1]);
  if (grade < 1 || grade > 12) return null;
  return { grade, letter: normalizeClassLetter(m[2]) };
}

const WEEKDAYS: Record<string, number> = {
  "1": 1, пн: 1, понедельник: 1, mon: 1, monday: 1, дс: 1, дүйсенбі: 1,
  "2": 2, вт: 2, вторник: 2, tue: 2, tuesday: 2, сс: 2, сейсенбі: 2,
  "3": 3, ср: 3, среда: 3, wed: 3, wednesday: 3, сәрсенбі: 3,
  "4": 4, чт: 4, четверг: 4, thu: 4, thursday: 4, бс: 4, бейсенбі: 4,
  "5": 5, пт: 5, пятница: 5, fri: 5, friday: 5, жм: 5, жұма: 5,
  "6": 6, сб: 6, суббота: 6, sat: 6, saturday: 6, сн: 6, сенбі: 6,
  "7": 7, вс: 7, воскресенье: 7, sun: 7, sunday: 7, жс: 7, жексенбі: 7,
};

export function parseWeekday(value: string): number | null {
  return WEEKDAYS[value.trim().toLowerCase().replace(/\.$/, "")] ?? null;
}

/** "8:00", "08.00", "8:00:00" → "08:00" */
export function parseTime(value: string): string | null {
  const m = value.trim().match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/** "8:00-8:40" or "8:00–8:40" → ["08:00", "08:40"] */
export function parseTimeRange(value: string): [string, string] | null {
  const parts = value.split(/\s*[-–—]\s*/);
  if (parts.length !== 2) return null;
  const a = parseTime(parts[0]);
  const b = parseTime(parts[1]);
  return a && b ? [a, b] : null;
}

/** ISO "2026-12-15", "15.12.2026", "15.12.26", "15/12/2026" → "2026-12-15" */
export function parseDate(value: string): string | null {
  const v = value.trim();
  let y: number, m: number, d: number;
  let match = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/))) {
    d = Number(match[1]);
    m = Number(match[2]);
    y = Number(match[3]);
    if (y < 100) y += 2000;
  } else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseAssessmentKind(value: string): "sor" | "soch" | null {
  const v = value.trim().toLowerCase();
  if (["сор", "sor", "бжб", "sau", "summative for the unit"].includes(v)) return "sor";
  if (["соч", "soch", "тжб", "sat", "summative for the term", "summative for the quarter"].includes(v)) return "soch";
  return null;
}
