/** Countdown to a СОР/СОЧ. Never invents a time: without one it counts calendar days only. */
import { daysBetween, localDate } from "./dates";
import { zonedToUtc } from "./time-zone";

export type CountdownTone = "calm" | "soon" | "near" | "imminent" | "running" | "done";

export type Countdown = {
  tone: CountdownTone;
  /** "dh": days + hours, "hm": hours + minutes, "days": calendar days (no time known), "today": today without a time. */
  format: "dh" | "hm" | "days" | "today" | "running" | "done";
  days: number;
  hours: number;
  minutes: number;
  /** Milliseconds until the start (only when the time is known). */
  ms: number | null;
};

/** How long an assessment counts as "in progress" after its start. */
export const RUNNING_MS = 90 * 60_000;
const DAY = 86_400_000;

function toneForDays(d: number): CountdownTone {
  if (d > 7) return "calm";
  if (d >= 3) return "soon";
  if (d >= 1) return "near";
  return "imminent";
}

export function countdown(now: Date, target: { date: string; startsAt: string | null }, timeZone: string): Countdown {
  const today = localDate(now, timeZone);
  if (!target.startsAt) {
    const days = daysBetween(today, target.date);
    if (days < 0) return { tone: "done", format: "done", days: 0, hours: 0, minutes: 0, ms: null };
    if (days === 0) return { tone: "imminent", format: "today", days: 0, hours: 0, minutes: 0, ms: null };
    return { tone: toneForDays(days), format: "days", days, hours: 0, minutes: 0, ms: null };
  }
  const start = zonedToUtc(target.date, target.startsAt.slice(0, 5), timeZone).getTime();
  const ms = start - now.getTime();
  if (ms <= -RUNNING_MS) return { tone: "done", format: "done", days: 0, hours: 0, minutes: 0, ms };
  if (ms <= 0) return { tone: "running", format: "running", days: 0, hours: 0, minutes: 0, ms };
  const totalMinutes = Math.ceil(ms / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return { tone: toneForDays(ms / DAY), format: ms >= DAY ? "dh" : "hm", days, hours, minutes, ms };
}

/** Is the assessment over (moves to history)? */
export function isPast(now: Date, target: { date: string; startsAt: string | null }, timeZone: string) {
  return countdown(now, target, timeZone).tone === "done";
}

/** Soft colour classes per tone; red is an accent, not an alarm. */
export const TONE_CLASSES: Record<CountdownTone, { chip: string; bar: string }> = {
  calm: { chip: "bg-accent-soft text-accent-ink", bar: "bg-accent" },
  soon: { chip: "bg-warning-soft text-warning", bar: "bg-warning" },
  near: { chip: "bg-orange-soft text-orange", bar: "bg-orange" },
  imminent: { chip: "bg-danger-soft text-danger", bar: "bg-danger" },
  running: { chip: "bg-danger-soft text-danger", bar: "bg-danger" },
  done: { chip: "bg-surface-2 text-muted", bar: "bg-border-strong" },
};
