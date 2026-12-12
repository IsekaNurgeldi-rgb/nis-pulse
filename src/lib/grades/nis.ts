/**
 * Official NIS grading ("Правила оценивания учащихся АОО НИШ", 28.08.2025):
 * quarter % = СОР share * 50 + СОЧ share * 50 (СОР only = 100%), rounded to a whole %.
 * 0-39 → 2, 40-64 → 3, 65-84 → 4, 85-100 → 5. Year grade = mean of quarter grades, rounded.
 */
export type Mark = 2 | 3 | 4 | 5;
export type Entry = { kind: "sor" | "soch"; score: number; maxScore: number };

export const THRESHOLDS: Record<Mark, number> = { 2: 0, 3: 40, 4: 65, 5: 85 };

/** Half away from zero, the way the rules round (72.5 → 73), robust to float noise. */
export function roundHalfUp(x: number): number {
  return Math.floor(x + 0.5 + 1e-9);
}

export function markFromPercent(percent: number): Mark {
  if (percent >= 85) return 5;
  if (percent >= 65) return 4;
  if (percent >= 40) return 3;
  return 2;
}

function share(entries: Entry[]): number | null {
  const max = entries.reduce((s, e) => s + e.maxScore, 0);
  if (max <= 0) return null;
  return entries.reduce((s, e) => s + e.score, 0) / max;
}

export type QuarterResult = { percent: number; exact: number; mark: Mark; sorShare: number | null; sochShare: number | null; sorOnly: boolean };

/**
 * @param sorOnly the subject has no СОЧ this quarter (Q2 of semester subjects, Q4 with external exam, PE).
 * Returns null when there is nothing to compute yet.
 */
export function quarterResult(entries: Entry[], sorOnly = false): QuarterResult | null {
  const sor = share(entries.filter((e) => e.kind === "sor"));
  const soch = sorOnly ? null : share(entries.filter((e) => e.kind === "soch"));
  let exact: number;
  if (sorOnly || soch === null) {
    if (sor === null) return null;
    exact = sor * 100;
  } else if (sor === null) {
    exact = soch * 100;
  } else {
    exact = sor * 50 + soch * 50;
  }
  const percent = roundHalfUp(exact);
  return { percent, exact, mark: markFromPercent(percent), sorShare: sor, sochShare: soch, sorOnly: sorOnly || soch === null };
}

export function yearMark(quarterMarks: Mark[]): Mark | null {
  if (quarterMarks.length === 0) return null;
  const mean = quarterMarks.reduce((s, m) => s + m, 0) / quarterMarks.length;
  return roundHalfUp(mean) as Mark;
}

/**
 * Minimum СОЧ score (out of sochMax) to reach the target mark this quarter, given the СОР entered.
 * "reached" if already guaranteed with 0, "impossible" if even full marks are not enough.
 */
export function requiredSoch(sorEntries: Entry[], sochMax: number, target: Mark):
  | { status: "reached" }
  | { status: "impossible"; best: Mark }
  | { status: "needs"; score: number; percentOfMax: number }
  | { status: "no_sor" } {
  const sor = share(sorEntries.filter((e) => e.kind === "sor"));
  if (sor === null) return { status: "no_sor" };
  const need = THRESHOLDS[target] - 0.5; // percent rounds half up
  const sochSharePct = (need - sor * 50) / 50; // required СОЧ share
  if (sochSharePct <= 0) return { status: "reached" };
  if (sochSharePct > 1 + 1e-9) return { status: "impossible", best: markFromPercent(roundHalfUp(sor * 50 + 50)) };
  // Smallest score at half-point granularity that works.
  const step = 0.5;
  let score = Math.ceil((sochSharePct * sochMax) / step - 1e-9) * step;
  while (score > 0 && roundHalfUp(sor * 50 + ((score - step) / sochMax) * 50) >= THRESHOLDS[target]) score -= step;
  score = Math.min(score, sochMax);
  return { status: "needs", score, percentOfMax: Math.round((score / sochMax) * 100) };
}
