import { addDays, daysBetween, weekdayOf } from "./dates";

export type Recurrence = "none" | "daily" | "weekly" | "monthly";

/** Dates in [from, to] on which an event starting at `start` occurs. */
export function occurrences(start: string, rule: Recurrence, from: string, to: string, until?: string | null): string[] {
  const end = until && until < to ? until : to;
  if (rule === "none") return start >= from && start <= end ? [start] : [];
  const out: string[] = [];
  if (rule === "daily" || rule === "weekly") {
    const step = rule === "daily" ? 1 : 7;
    let d = start;
    if (d < from) {
      const skip = Math.ceil(daysBetween(start, from) / step) * step;
      d = addDays(start, skip);
    }
    for (; d <= end && out.length < 400; d = addDays(d, step)) out.push(d);
    return out;
  }
  // Monthly on the same day; months without that day are skipped (31st → no Feb).
  const [sy, sm, sd] = start.split("-").map(Number);
  for (let i = 0; i < 240 && out.length < 400; i++) {
    const y = sy + Math.floor((sm - 1 + i) / 12);
    const m = ((sm - 1 + i) % 12) + 1;
    const candidate = `${y}-${String(m).padStart(2, "0")}-${String(sd).padStart(2, "0")}`;
    const real = new Date(Date.UTC(y, m - 1, sd));
    if (real.getUTCMonth() !== m - 1) continue;
    if (candidate > end) break;
    if (candidate >= from) out.push(candidate);
  }
  return out;
}

/** Next fire time after `now` for a recurring reminder (UTC instants; month step in UTC). */
export function nextReminderTime(at: Date, rule: Recurrence, now: Date): Date | null {
  if (rule === "none") return null;
  const next = new Date(at);
  for (let i = 0; i < 1000 && next <= now; i++) {
    if (rule === "daily") next.setUTCDate(next.getUTCDate() + 1);
    else if (rule === "weekly") next.setUTCDate(next.getUTCDate() + 7);
    else next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next;
}

export { weekdayOf };
