import type { PracticeQuestion } from "@/db/schema/prepare";

/** Parses "3,5", " 3.5 ", "-2" into a number; null if not a number. */
export function parseNumber(value: string): number | null {
  const v = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(v)) return null;
  return Number(v);
}

export type QuestionResult = { correct: boolean | null };

/** Choice and numeric answers are checked automatically; open answers are self-checked against the sample (null). */
export function gradeAnswers(questions: PracticeQuestion[], answers: (string | number | null)[]) {
  const results: QuestionResult[] = questions.map((q, i) => {
    const a = answers[i];
    if (q.kind === "choice") return { correct: typeof a === "number" && a === q.answer };
    if (q.kind === "numeric") {
      const n = typeof a === "number" ? a : typeof a === "string" ? parseNumber(a) : null;
      return { correct: n !== null && Math.abs(n - q.answer) <= Math.max(q.tolerance, 1e-9) };
    }
    return { correct: null };
  });
  const gradable = results.filter((r) => r.correct !== null).length;
  const correct = results.filter((r) => r.correct === true).length;
  const weakTopics = [...new Set(questions.filter((_, i) => results[i].correct === false).map((q) => q.topic))];
  const byTopic = new Map<string, { topic: string; correct: number; total: number }>();
  questions.forEach((q, i) => {
    if (results[i].correct === null) return;
    const v = byTopic.get(q.topic) ?? { topic: q.topic, correct: 0, total: 0 };
    v.total++;
    if (results[i].correct) v.correct++;
    byTopic.set(q.topic, v);
  });
  return { results, gradable, correct, weakTopics, perTopic: [...byTopic.values()] };
}
