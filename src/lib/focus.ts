/** Focus methods and growth rules for Focus Garden. */
export type Method = "pomodoro" | "52_17" | "flowtime" | "micro" | "deep" | "custom";

export const METHODS: Record<Method, { focus: number | null; rest: number; longRest?: number; cycles?: number }> = {
  pomodoro: { focus: 25, rest: 5, longRest: 15, cycles: 4 },
  "52_17": { focus: 52, rest: 17 },
  flowtime: { focus: null, rest: 0 },
  micro: { focus: 10, rest: 3 },
  deep: { focus: 45, rest: 15 },
  custom: { focus: 30, rest: 5 },
};

/** A tree is fully grown after ~5 hours of focus (e.g. 12 pomodoros). */
export const ADULT_SECONDS = 5 * 3600;
/** At most this much of one session counts toward growth, so long sessions are not rewarded. */
export const MAX_GROWTH_PER_SESSION = 60 * 60;
/** Sessions shorter than this do not count (accidental starts). */
export const MIN_SESSION_SECONDS = 60;

/** Continuous growth 0..1 for the 3D scene (ease-out: early sessions show visible progress). */
export function growthFraction(seconds: number): number {
  const x = Math.max(0, Math.min(1, seconds / ADULT_SECONDS));
  return 1 - Math.pow(1 - x, 1.6);
}

export function stageOf(g: number): 1 | 2 | 3 | 4 | 5 | 6 {
  if (g >= 0.97) return 6;
  if (g >= 0.75) return 5;
  if (g >= 0.52) return 4;
  if (g >= 0.32) return 3;
  if (g >= 0.14) return 2;
  return 1;
}

/** Focused seconds from real timestamps: (end - start) - paused time, never negative. */
export function focusedSeconds(s: { startedAt: Date; pausedAt: Date | null; pausedSeconds: number }, end: Date): number {
  const pausedNow = s.pausedAt ? Math.max(0, (end.getTime() - s.pausedAt.getTime()) / 1000) : 0;
  return Math.max(0, Math.floor((end.getTime() - s.startedAt.getTime()) / 1000 - s.pausedSeconds - pausedNow));
}
