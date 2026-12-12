/**
 * DemoProvider: clearly labelled synthetic grades so a student can try NIS Connect
 * without any school account. Deterministic, generated on the device, never stored.
 */
import type { ParsedGrade } from "@/lib/grades/parse";

const PATTERN: { kind: "sor" | "soch"; score: number; max: number }[][] = [
  [{ kind: "sor", score: 18, max: 20 }, { kind: "sor", score: 9, max: 10 }, { kind: "soch", score: 26, max: 30 }],
  [{ kind: "sor", score: 11, max: 20 }, { kind: "sor", score: 6, max: 10 }],
  [{ kind: "sor", score: 14, max: 20 }, { kind: "sor", score: 13, max: 15 }, { kind: "soch", score: 17, max: 25 }],
  [{ kind: "sor", score: 7, max: 15 }, { kind: "soch", score: 12, max: 30 }],
];

export function demoGrades(subjects: { id: string; name: string }[]): ParsedGrade[] {
  return subjects.slice(0, PATTERN.length).flatMap((s, i) =>
    PATTERN[i].map((p, n) => ({
      subjectId: s.id,
      subjectText: s.name,
      kind: p.kind,
      score: p.score,
      maxScore: p.max,
      date: null,
      title: p.kind === "soch" ? null : `#${n + 1}`,
    })),
  );
}
