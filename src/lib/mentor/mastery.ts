/**
 * How well a student knows a topic, from practice results and their own
 * rating. Grades alone never decide it. Labels are neutral, never negative.
 */
import { addDays } from "../dates";

export type MasteryInput = { practiceCorrect: number; practiceTotal: number; selfRating: number | null };
export type MasteryLevel = "unknown" | "needs_review" | "getting_there" | "confident";

/** 0..1, or null when there is no evidence at all. */
export function masteryScore(m: MasteryInput): number | null {
  const hasPractice = m.practiceTotal > 0;
  const self = m.selfRating ? (m.selfRating - 1) / 4 : null;
  if (!hasPractice && self === null) return null;
  // Laplace smoothing: one right answer out of one is not "mastered".
  const practice = hasPractice ? (m.practiceCorrect + 1) / (m.practiceTotal + 2) : null;
  if (practice !== null && self !== null) return 0.7 * practice + 0.3 * self;
  return (practice ?? self)!;
}

export function masteryLevel(score: number | null): MasteryLevel {
  if (score === null) return "unknown";
  if (score < 0.5) return "needs_review";
  if (score < 0.8) return "getting_there";
  return "confident";
}

/** Spaced repetition: the better the topic is known, the longer until the next review. */
export function nextReviewOn(today: string, score: number | null): string {
  const s = score ?? 0.4;
  const interval = s < 0.5 ? 1 : s < 0.7 ? 2 : s < 0.85 ? 4 : 7;
  return addDays(today, interval);
}

/** Normalises a topic title for matching ("Иммунитет " = "иммунитет"). */
export const topicKey = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();
