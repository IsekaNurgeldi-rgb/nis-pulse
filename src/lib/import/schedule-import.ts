import { parseCsv } from "./csv";
import { parseAssessmentKind, parseClassLabel, parseDate, parseTime, parseTimeRange, parseWeekday } from "./normalize";

export type SubjectRef = { id: string; code: string; aliases: string[] };
export type ImportIssue = { row: number; raw: Record<string, string>; reason: IssueReason };
export type IssueReason =
  | "missing_field"
  | "bad_class"
  | "bad_weekday"
  | "bad_period"
  | "bad_time"
  | "bad_date"
  | "bad_type"
  | "bad_quarter"
  | "unknown_subject"
  | "conflict";

export type ParsedLesson = {
  grade: number;
  letter: string;
  subjectId: string;
  weekday: number;
  period: number;
  startsAt: string;
  endsAt: string;
  room: string | null;
};

export type ParsedAssessment = {
  grade: number;
  letter: string;
  subjectId: string;
  kind: "sor" | "soch";
  date: string;
  startsAt: string | null;
  quarter: number | null;
  title: string | null;
  room: string | null;
};

const HEADER_ALIASES: Record<string, string[]> = {
  class: ["class", "класс", "сынып"],
  weekday: ["weekday", "day", "день", "день недели", "күн", "апта күні"],
  period: ["period", "lesson", "урок", "№", "номер урока", "сабақ"],
  start: ["start", "starts", "начало", "басталуы", "time", "время", "уақыты"],
  end: ["end", "ends", "конец", "аяқталуы"],
  subject: ["subject", "предмет", "пән"],
  room: ["room", "кабинет", "каб", "каб.", "аудитория"],
  type: ["type", "тип", "вид", "түрі"],
  date: ["date", "дата", "күні"],
  quarter: ["quarter", "term", "четверть", "тоқсан"],
  title: ["title", "topic", "тема", "название", "тақырып", "бөлім", "раздел"],
};

function mapHeaders(header: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  header.forEach((h, i) => {
    const key = h.trim().toLowerCase();
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(key) && map[field] === undefined) map[field] = i;
    }
  });
  return map;
}

export function matchSubject(value: string, subjects: SubjectRef[]): string | null {
  const v = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (!v) return null;
  const hit = subjects.find((s) => s.code === v || s.aliases.includes(v));
  return hit?.id ?? null;
}

function rowsWithHeader(text: string) {
  const table = parseCsv(text);
  if (table.length === 0) return { header: {} as Record<string, number>, body: [] as string[][], headerRow: [] as string[] };
  return { header: mapHeaders(table[0]), body: table.slice(1), headerRow: table[0] };
}

function rawOf(headerRow: string[], cells: string[]) {
  return Object.fromEntries(headerRow.map((h, i) => [h || `col${i + 1}`, cells[i] ?? ""]));
}

export class ImportFormatError extends Error {}

export function parseLessonsCsv(text: string, subjects: SubjectRef[]) {
  const { header, body, headerRow } = rowsWithHeader(text);
  for (const f of ["class", "weekday", "period", "subject", "start"]) {
    if (header[f] === undefined) throw new ImportFormatError(`missing_column:${f}`);
  }
  const rows: ParsedLesson[] = [];
  const issues: ImportIssue[] = [];
  const seen = new Map<string, ParsedLesson>();
  body.forEach((cells, i) => {
    const rowNumber = i + 2;
    const raw = rawOf(headerRow, cells);
    const get = (f: string) => (header[f] === undefined ? "" : (cells[header[f]] ?? "").trim());
    const issue = (reason: IssueReason) => issues.push({ row: rowNumber, raw, reason });

    if (!get("class") || !get("weekday") || !get("period") || !get("subject") || !get("start")) return issue("missing_field");
    const cls = parseClassLabel(get("class"));
    if (!cls) return issue("bad_class");
    const weekday = parseWeekday(get("weekday"));
    if (!weekday) return issue("bad_weekday");
    const period = Number(get("period"));
    if (!Number.isInteger(period) || period < 0 || period > 15) return issue("bad_period");
    let start = parseTime(get("start"));
    let end = get("end") ? parseTime(get("end")) : null;
    if (!start && !get("end")) [start, end] = parseTimeRange(get("start")) ?? [null, null];
    if (!start || !end || end <= start) return issue("bad_time");
    const subjectId = matchSubject(get("subject"), subjects);
    if (!subjectId) return issue("unknown_subject");

    const lesson: ParsedLesson = { ...cls, subjectId, weekday, period, startsAt: start, endsAt: end, room: get("room") || null };
    const key = `${cls.grade}${cls.letter}|${weekday}|${period}`;
    const prev = seen.get(key);
    if (prev) {
      // Exact duplicate rows are dropped; two different lessons in one slot need a human.
      if (prev.subjectId !== subjectId || prev.startsAt !== start) issue("conflict");
      return;
    }
    seen.set(key, lesson);
    rows.push(lesson);
  });
  return { rows, issues, total: body.length };
}

export function parseAssessmentsCsv(text: string, subjects: SubjectRef[]) {
  const { header, body, headerRow } = rowsWithHeader(text);
  for (const f of ["class", "type", "subject", "date"]) {
    if (header[f] === undefined) throw new ImportFormatError(`missing_column:${f}`);
  }
  const rows: ParsedAssessment[] = [];
  const issues: ImportIssue[] = [];
  const seen = new Set<string>();
  body.forEach((cells, i) => {
    const rowNumber = i + 2;
    const raw = rawOf(headerRow, cells);
    const get = (f: string) => (header[f] === undefined ? "" : (cells[header[f]] ?? "").trim());
    const issue = (reason: IssueReason) => issues.push({ row: rowNumber, raw, reason });

    if (!get("class") || !get("type") || !get("subject") || !get("date")) return issue("missing_field");
    const cls = parseClassLabel(get("class"));
    if (!cls) return issue("bad_class");
    const kind = parseAssessmentKind(get("type"));
    if (!kind) return issue("bad_type");
    const date = parseDate(get("date"));
    if (!date) return issue("bad_date");
    const startsAt = get("start") ? parseTime(get("start")) : null;
    if (get("start") && !startsAt) return issue("bad_time");
    const quarterRaw = get("quarter");
    const quarter = quarterRaw ? Number(quarterRaw) : null;
    if (quarter !== null && (!Number.isInteger(quarter) || quarter < 1 || quarter > 4)) return issue("bad_quarter");
    const subjectId = matchSubject(get("subject"), subjects);
    if (!subjectId) return issue("unknown_subject");

    const key = `${cls.grade}${cls.letter}|${subjectId}|${kind}|${date}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ ...cls, subjectId, kind, date, startsAt, quarter, title: get("title") || null, room: get("room") || null });
  });
  return { rows, issues, total: body.length };
}

/** More than this share of broken rows means the file is probably the wrong one: publish nothing. */
export const MAX_ISSUE_SHARE = 0.5;

export function googleSheetCsvUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== "docs.google.com") return null;
  const m = u.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
  if (!m) return null;
  const gid = u.searchParams.get("gid") ?? u.hash.match(/gid=(\d+)/)?.[1] ?? "0";
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`;
}
