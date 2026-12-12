import type { Mark, QuarterResult } from "@/lib/grades/nis";

export type Hint =
  | { kind: "below_target"; subject: string; percent: number; target: Mark }
  | { kind: "overdue"; count: number }
  | { kind: "soch_unprepared"; subject: string; date: string; assessmentId: string }
  | { kind: "focus_drop"; thisWeek: number; lastWeek: number }
  | { kind: "no_activity" };

export type HintInput = {
  subjects: { name: string; target: Mark | null; current: QuarterResult | null }[];
  overdue: number;
  upcomingSoch: { id: string; subject: string; date: string; prep: { total: number; done: number } | undefined }[];
  focusMinutes: { thisWeek: number; lastWeek: number };
  activity: number;
};

/** Rule-based observations only from the student's own data: no guesses, no fake numbers. */
export function weeklyHints(i: HintInput): Hint[] {
  const out: Hint[] = [];
  for (const s of i.subjects) {
    if (s.target && s.current && s.current.mark < s.target) out.push({ kind: "below_target", subject: s.name, percent: s.current.percent, target: s.target });
  }
  if (i.overdue > 0) out.push({ kind: "overdue", count: i.overdue });
  for (const a of i.upcomingSoch) {
    if (!a.prep || a.prep.done < a.prep.total / 2) out.push({ kind: "soch_unprepared", subject: a.subject, date: a.date, assessmentId: a.id });
  }
  const { thisWeek, lastWeek } = i.focusMinutes;
  if (lastWeek >= 60 && thisWeek < lastWeek / 2) out.push({ kind: "focus_drop", thisWeek, lastWeek });
  if (i.activity === 0) out.push({ kind: "no_activity" });
  return out;
}
