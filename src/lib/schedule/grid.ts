/**
 * Pure geometry for timetable screenshots laid out as a grid (aSc / NIS exports):
 * weekdays down the left, lesson numbers across the top, one coloured card per lesson
 * (a double lesson is one card over two columns). The browser OCR finds the anchors and
 * reads each card; this module decides where the rows, columns and cards are.
 */
import { parseTimeRange } from "@/lib/import/normalize";

export type Box = { text: string; x0: number; y0: number; x1: number; y1: number };
export type Axis = { start: number; step: number; first: number; last: number };
export type Rgb = [number, number, number];

const cx = (b: Box) => (b.x0 + b.x1) / 2;
const cy = (b: Box) => (b.y0 + b.y1) / 2;

// OCR often returns Latin look-alikes for Cyrillic day labels ("Cp", "IIт", "BT").
const LOOKALIKE: Record<string, string> = { p: "р", c: "с", t: "т", h: "н", b: "в", n: "п", a: "а", e: "е", o: "о", m: "м", k: "к", x: "х", y: "у" };
const DAY_ABBR: Record<string, number> = {
  пн: 1, вт: 2, ср: 3, чт: 4, пт: 5, сб: 6,
  дс: 1, сс: 2, бс: 4, жм: 5, сн: 6,
  mo: 1, mon: 1, tu: 2, tue: 2, we: 3, wed: 3, th: 4, thu: 4, fr: 5, fri: 5, sa: 6, sat: 6,
};

/** "Пн", "Cp" (OCR), "IIт", "Дс", "Mon" → 1..6. */
export function dayFromLabel(raw: string): number | null {
  const v = raw.trim().toLowerCase().replace(/[.:,]/g, "");
  if (DAY_ABBR[v]) return DAY_ABBR[v];
  const cyr = v.replace(/^ii|^ll|^il|^li/, "п").replace(/[a-z]/g, (ch) => LOOKALIKE[ch] ?? ch);
  return DAY_ABBR[cyr] ?? null;
}

/** Least-squares line through (index, position) anchors; null unless ≥2 distinct indexes. */
export function fitAxis(points: { i: number; pos: number }[]): Axis | null {
  const byIndex = new Map<number, number[]>();
  for (const p of points) byIndex.set(p.i, [...(byIndex.get(p.i) ?? []), p.pos]);
  const pts = [...byIndex].map(([i, ps]) => ({ i, pos: ps.sort((a, b) => a - b)[Math.floor(ps.length / 2)] }));
  if (pts.length < 2) return null;
  const n = pts.length;
  const mi = pts.reduce((s, p) => s + p.i, 0) / n;
  const mp = pts.reduce((s, p) => s + p.pos, 0) / n;
  const cov = pts.reduce((s, p) => s + (p.i - mi) * (p.pos - mp), 0);
  const vi = pts.reduce((s, p) => s + (p.i - mi) ** 2, 0);
  const step = cov / vi;
  if (!(step > 0)) return null;
  // Drop anchors that disagree with the line (misread numbers) and refit once.
  const good = pts.filter((p) => Math.abs(mp + step * (p.i - mi) - p.pos) < step * 0.35);
  if (good.length < pts.length && good.length >= 2) return fitAxis(good);
  return { start: mp - step * mi, step, first: Math.min(...pts.map((p) => p.i)), last: Math.max(...pts.map((p) => p.i)) };
}

export const at = (a: Axis, i: number) => a.start + a.step * i;

/** Rows from weekday labels in the left part of the image. */
export function findDayAxis(words: Box[], width: number): Axis | null {
  const pts = words.filter((w) => cx(w) < width * 0.3).flatMap((w) => {
    const d = dayFromLabel(w.text);
    return d ? [{ i: d, pos: cy(w), h: w.y1 - w.y0 }] : [];
  });
  const axis = fitAxis(pts);
  if (!axis) return null;
  // Weekday labels are big; a grid always runs at least Monday–Friday.
  return { ...axis, first: Math.min(axis.first, 1), last: Math.max(axis.last, 5) };
}

/** Columns from the lesson numbers ("1.", "2." …) in the header above the first row. */
export function findPeriodAxis(words: Box[], days: Axis): Axis | null {
  const top = at(days, days.first) - days.step / 2;
  const nums = words.flatMap((w) => {
    const m = w.text.trim().match(/^(\d{1,2})[.,]?$/);
    const n = m ? Number(m[1]) : 0;
    return n >= 1 && n <= 12 && cy(w) < top + days.step * 0.1 ? [{ i: n, pos: cx(w), y: cy(w) }] : [];
  });
  if (nums.length < 2) return null;
  // Keep the header line with the most numbers (times underneath also contain digits).
  const lines = new Map<number, typeof nums>();
  for (const n of nums) {
    const key = [...lines.keys()].find((y) => Math.abs(y - n.y) < days.step * 0.15) ?? n.y;
    lines.set(key, [...(lines.get(key) ?? []), n]);
  }
  const best = [...lines.values()].sort((a, b) => b.length - a.length)[0];
  const axis = fitAxis(best);
  return axis ? { ...axis, first: 1 } : null;
}

const dist = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const isBlank = (c: Rgb) => c[0] > 235 && c[1] > 235 && c[2] > 235;

/**
 * Cards in one row from each column's background colour: neighbours of the same colour
 * with no border line between them are one card (a double lesson). White = no lesson.
 */
export function segmentRow(colors: Rgb[], borderBetween: boolean[]): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  for (let i = 0; i < colors.length; i++) {
    if (isBlank(colors[i])) continue;
    const last = out.at(-1);
    if (last && last.to === i - 1 && !borderBetween[i - 1] && dist(colors[i - 1], colors[i]) < 22) last.to = i;
    else out.push({ from: i, to: i });
  }
  return out;
}

/** OCR'd lines of one card → subject and room. Lines carry their vertical centre as a share of the card height. */
export function readCard(lines: { text: string; y: number }[]): { subject: string; room: string } {
  const clean = lines.map((l) => ({ ...l, text: l.text.replace(/[|_~"“”'`]+/g, " ").replace(/\s+/g, " ").trim() })).filter((l) => l.text.length > 0);
  let room = "";
  const top = clean.find((l) => l.y < 0.33);
  const roomToken = top?.text.split(" ").find((t) => /^[\p{L}]{0,10}[-–]?\d{1,4}[\p{L}]?$/u.test(t) && /\d/.test(t));
  if (top && roomToken) room = roomToken.replace("–", "-");
  const middle = clean.filter((l) => l !== top && l.y >= 0.25 && l.y <= 0.8);
  const subject = (middle.length ? middle : clean.filter((l) => l !== top && l.y < 0.8)).map((l) => l.text).join(" ").trim();
  return { subject: subject.slice(0, 80), room: room.slice(0, 40) };
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** "8:30 - 9:10" (OCR may drop the colons: "1440-1520") from a header cell; only a plausible lesson length. */
export function headerTimes(text: string): [string, string] | null {
  const m = text.replace(/[,;]/g, ":").match(/(?<!\d)(\d{1,2})[:.]?(\d{2})\s*[-–—]+\s*(\d{1,2})[:.]?(\d{2})(?!\d)/);
  let r = m ? parseTimeRange(`${m[1]}:${m[2]}-${m[3]}:${m[4]}`) : null;
  if (!r) {
    // Only the start was readable ("830-90"): NIS lessons last 40 minutes; completeTimes() drops it if it does not fit.
    const st = text.match(/^\s*(\d{1,2})[:.]?(\d{2})\s*[-–—]/);
    const start = st ? Number(st[1]) * 60 + Number(st[2]) : NaN;
    if (!(start >= 7 * 60 && start < 20 * 60 && Number(st![2]) < 60)) return null;
    r = [hhmm(start), hhmm(start + 40)];
  }
  const len = minutes(r[1]) - minutes(r[0]);
  return len >= 30 && len <= 50 && minutes(r[0]) >= 7 * 60 ? r : null;
}

/**
 * Fills lessons whose header times were unreadable from their readable neighbours
 * (same lesson length and break as the rest of the day). Out-of-order readings are dropped.
 */
export function completeTimes(read: Map<number, [string, string] | null>, periods: number[]): Map<number, [string, string] | null> {
  const known = periods.filter((p) => read.get(p)).map((p) => ({ p, s: minutes(read.get(p)![0]), e: minutes(read.get(p)![1]) }));
  const ok = known.filter((k, i) => known.slice(0, i).every((j) => j.e <= k.s - (k.p - j.p - 1) * 40));
  const out = new Map<number, [string, string] | null>(periods.map((p) => [p, null]));
  if (!ok.length) return out;
  const lens = ok.map((k) => k.e - k.s).sort((a, b) => a - b);
  const len = lens[Math.floor(lens.length / 2)];
  const gaps = ok.flatMap((k, i) => (i > 0 && k.p === ok[i - 1].p + 1 ? [k.s - ok[i - 1].e] : [])).sort((a, b) => a - b);
  const gap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 10;
  for (const p of periods) {
    const exact = ok.find((k) => k.p === p);
    if (exact) { out.set(p, [hhmm(exact.s), hhmm(exact.e)]); continue; }
    const prev = [...ok].reverse().find((k) => k.p < p);
    const next = ok.find((k) => k.p > p);
    const s = prev ? prev.e + gap + (p - prev.p - 1) * (len + gap) : next!.s - (next!.p - p) * (len + gap);
    if (s >= 7 * 60 && s + len < 22 * 60) out.set(p, [hhmm(s), hhmm(s + len)]);
  }
  return out;
}

const DAY_NAMES = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];

export type GridLesson = { weekday: number; period: number; subject: string; room: string; times: [string, string] | null };

/** Lines the week-text parser understands: "Понедельник\n1. 08:30-09:10 Bio каб. CHB-201". */
export function gridToText(lessons: GridLesson[]): string {
  const out: string[] = [];
  for (let d = 1; d <= 6; d++) {
    const day = lessons.filter((l) => l.weekday === d && l.subject).sort((a, b) => a.period - b.period);
    if (!day.length) continue;
    out.push(DAY_NAMES[d - 1]);
    for (const l of day) out.push(`${l.period}. ${l.times ? `${l.times[0]}-${l.times[1]} ` : ""}${l.subject}${l.room ? ` каб. ${l.room}` : ""}`);
  }
  return out.join("\n");
}
