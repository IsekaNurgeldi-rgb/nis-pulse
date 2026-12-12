/**
 * Turns a pasted week schedule into lessons. Understands:
 * - day headers ("Понедельник", "Пн:", "Дүйсенбі", "Monday") followed by lesson lines;
 * - "Пн: Математика, Физика, Химия" on one line;
 * - lesson lines with optional number, time range and room ("1. 08:00-08:40 Физика каб. 204");
 * - tables copied from Excel / Google Sheets with weekdays as column headers.
 * Missing times come from the bell schedule.
 */
import { matchSubjectName, type SubjectNames } from "@/lib/grades/parse";
import { parseCsv } from "@/lib/import/csv";
import { parseTimeRange, parseWeekday } from "@/lib/import/normalize";

export type Bell = { start: string; end: string };

/** A common NIS bell schedule; the student can change it before saving. */
export const DEFAULT_BELLS: Bell[] = [
  { start: "08:00", end: "08:40" },
  { start: "08:50", end: "09:30" },
  { start: "09:45", end: "10:25" },
  { start: "10:40", end: "11:20" },
  { start: "11:30", end: "12:10" },
  { start: "12:30", end: "13:10" },
  { start: "13:20", end: "14:00" },
  { start: "14:10", end: "14:50" },
  { start: "15:00", end: "15:40" },
  { start: "15:50", end: "16:30" },
];

export type DraftLesson = {
  weekday: number;
  period: number;
  startsAt: string;
  endsAt: string;
  subjectId: string | null;
  subjectText: string;
  room: string;
};

export function bellFor(period: number, bells: Bell[] = DEFAULT_BELLS): Bell {
  const b = bells[period - 1];
  if (b) return b;
  const last = bells.at(-1) ?? DEFAULT_BELLS[0];
  const shift = (t: string, n: number) => {
    const m = Math.min(23 * 60 + 59, Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + n);
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };
  const extra = (period - bells.length) * 50;
  return { start: shift(last.start, extra), end: shift(last.end, extra) };
}

const TIME_RANGE_RE = /(\d{1,2}[:.]\d{2})\s*[-–—]\s*(\d{1,2}[:.]\d{2})/;
const LEADING_NUM_RE = /^\s*(\d{1,2})\s*(?:[.):-]|-?й|урок)?\s+/i;
const ROOM_RE = /(?:каб(?:инет)?\.?|ауд\.?|room|кабинет|бөлме)\s*([\p{L}\d-]{1,10})/iu;
const DAY_PREFIX_RE = /^\s*([\p{L}]{2,12})\.?\s*[:\-–—]\s*(.*)$/u;

function dayOf(token: string): number | null {
  const v = token.trim().toLowerCase().replace(/[.:]$/, "");
  return /^\d+$/.test(v) ? null : parseWeekday(v);
}

/** One lesson cell or line: "08:00-08:40 Физика каб 204" → parts. */
function lessonFrom(raw: string, subjects: SubjectNames[]) {
  let text = raw.trim();
  if (!text || /^[-–—]+$/.test(text)) return null;
  let period: number | null = null;
  const num = text.match(LEADING_NUM_RE);
  if (num && Number(num[1]) <= 15) {
    period = Number(num[1]);
    text = text.slice(num[0].length);
  }
  const range = text.match(TIME_RANGE_RE);
  const times = range ? parseTimeRange(`${range[1]}-${range[2]}`) : null;
  if (range) text = text.replace(range[0], " ");
  const room = text.match(ROOM_RE);
  if (room) text = text.replace(room[0], " ");
  const name = text.replace(/[|,;]+/g, " ").replace(/\s+/g, " ").trim();
  if (!name || /^\d+$/.test(name)) return null;
  // The longest leading word run that names a subject; the rest may be a room ("Физика 204").
  const words = name.split(" ");
  // "Физика 204": a trailing number is a room, not part of the name.
  let roomTail = "";
  if (words.length > 1 && /^\d{1,4}[\p{L}]?$/u.test(words.at(-1)!)) roomTail = words.pop()!;
  let subjectId: string | null = null;
  let used = words.length;
  for (let n = Math.min(5, words.length); n >= 1 && !subjectId; n--) {
    subjectId = matchSubjectName(words.slice(0, n).join(" "), subjects);
    if (subjectId) used = n;
  }
  const tail = [words.slice(used).join(" "), roomTail].filter(Boolean).join(" ");
  return {
    period,
    times,
    subjectId,
    subjectText: subjectId ? words.slice(0, used).join(" ") : name.slice(0, 80),
    room: (room?.[1] ?? (/^[\p{L}\d-]{1,6}$/u.test(tail) ? tail : "")).slice(0, 40),
  };
}

function fromTable(rows: string[][], subjects: SubjectNames[], bells: Bell[]): DraftLesson[] | null {
  const headerIdx = rows.findIndex((r) => r.filter((c) => dayOf(c) !== null).length >= 2);
  if (headerIdx < 0) return null;
  const header = rows[headerIdx].map((c) => dayOf(c));
  const out: DraftLesson[] = [];
  let row = 0;
  for (const cells of rows.slice(headerIdx + 1)) {
    if (cells.every((c) => !c.trim())) continue;
    row++;
    // A first column with a number or a time range sets the period / times for the whole row.
    const first = cells[0]?.trim() ?? "";
    const rowPeriod = /^\d{1,2}$/.test(first) ? Number(first) : null;
    const rowRange = first.match(TIME_RANGE_RE);
    const rowTimes = rowRange ? parseTimeRange(`${rowRange[1]}-${rowRange[2]}`) : null;
    cells.forEach((cell, i) => {
      const weekday = header[i];
      if (!weekday) return;
      const l = lessonFrom(cell, subjects);
      if (!l) return;
      const period = l.period ?? rowPeriod ?? row;
      const t = l.times ?? rowTimes ?? [bellFor(period, bells).start, bellFor(period, bells).end];
      out.push({ weekday, period, startsAt: t[0], endsAt: t[1], subjectId: l.subjectId, subjectText: l.subjectText, room: l.room });
    });
  }
  return out;
}

export function parseWeekText(text: string, subjects: SubjectNames[], bells: Bell[] = DEFAULT_BELLS): DraftLesson[] {
  const clean = text.replace(/\r/g, "").trim();
  if (!clean) return [];
  // Tables pasted from a spreadsheet arrive tab-separated; CSV from a sheet link has commas.
  if (clean.includes("\t") || /(^|\n)[^\n]*,[^\n]*,/.test(clean)) {
    const rows = clean.includes("\t") ? clean.split("\n").map((l) => l.split("\t")) : parseCsv(clean);
    const table = fromTable(rows, subjects, bells);
    if (table && table.length) return dedupe(table);
  }
  const out: DraftLesson[] = [];
  let day: number | null = null;
  let counter = 0;
  const push = (raw: string) => {
    if (!day) return;
    const l = lessonFrom(raw, subjects);
    if (!l) return;
    counter = l.period ?? counter + 1;
    const t = l.times ?? [bellFor(counter, bells).start, bellFor(counter, bells).end];
    out.push({ weekday: day, period: counter, startsAt: t[0], endsAt: t[1], subjectId: l.subjectId, subjectText: l.subjectText, room: l.room });
  };
  for (const line of clean.split("\n")) {
    if (!line.trim()) continue;
    const only = dayOf(line);
    if (only) {
      day = only;
      counter = 0;
      continue;
    }
    const pref = line.match(DAY_PREFIX_RE);
    if (pref && dayOf(pref[1])) {
      day = dayOf(pref[1]);
      counter = 0;
      for (const part of pref[2].split(/[,;]/)) push(part);
      continue;
    }
    push(line);
  }
  return dedupe(out);
}

/** One lesson per (weekday, period); later lines win. */
export function dedupe(lessons: DraftLesson[]): DraftLesson[] {
  const map = new Map<string, DraftLesson>();
  for (const l of lessons) if (l.weekday >= 1 && l.weekday <= 7 && l.period >= 0 && l.period <= 15) map.set(`${l.weekday}:${l.period}`, l);
  return [...map.values()].sort((a, b) => a.weekday - b.weekday || a.period - b.period);
}
