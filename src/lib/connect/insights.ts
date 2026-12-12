/**
 * Local, deterministic insights for Mode B results: computed on the device, no AI call,
 * no storage. They point at subjects to look at; they do not diagnose knowledge gaps.
 */
import { THRESHOLDS, type Mark } from "@/lib/grades/nis";
import type { ConnectSubject } from "./journal";

export type Insight = { key: string; name: string; kind: "low" | "close" | "no_soch"; percent: number; mark: Mark; next?: Mark; gap?: number };

export function connectInsights(subjects: ConnectSubject[]): Insight[] {
  const out: Insight[] = [];
  for (const s of subjects) {
    const r = s.result;
    if (!r) continue;
    const base = { key: s.key, name: s.name, percent: r.percent, mark: r.mark };
    if (r.mark <= 3) out.push({ ...base, kind: "low" });
    if (r.mark < 5) {
      const next = (r.mark + 1) as Mark;
      const gap = THRESHOLDS[next] - r.percent;
      if (gap > 0 && gap <= 3) out.push({ ...base, kind: "close", next, gap });
    }
    if (!s.entries.some((e) => e.kind === "soch") && r.mark < 5) out.push({ ...base, kind: "no_soch" });
  }
  return out.sort((a, b) => a.percent - b.percent);
}

export type ManualEntry = { subjectId: string; quarter: number; kind: "sor" | "soch"; score: number; maxScore: number; date: string | null };

/** True when the same result is already among the student's manual grades (no double counting). */
export function isAlreadyManual(e: { subjectId: string | null; kind: "sor" | "soch"; score: number; maxScore: number | null; date: string | null }, quarter: number, manual: ManualEntry[]): boolean {
  if (!e.subjectId || e.maxScore === null) return false;
  return manual.some(
    (m) => m.subjectId === e.subjectId && m.quarter === quarter && m.kind === e.kind && m.score === e.score && m.maxScore === e.maxScore && (m.date === null || e.date === null || m.date === e.date),
  );
}

/**
 * Several sources can be connected at once. For each identical result (subject, type,
 * score, maximum) the source that shows it most often is kept and the same result from
 * other sources is not counted again. Repeats inside one source stay: two equal СОР
 * scores are legitimate.
 */
export function crossSourceDuplicates<T extends { uid: number; source: string; subjectId: string | null; subjectText: string; kind: "sor" | "soch"; score: number; maxScore: number | null }>(rows: T[]): Set<number> {
  const byKey = new Map<string, Map<string, T[]>>();
  for (const r of rows) {
    const k = `${r.subjectId ?? r.subjectText.toLowerCase()}|${r.kind}|${r.score}|${r.maxScore}`;
    const bySource = byKey.get(k) ?? new Map<string, T[]>();
    bySource.set(r.source, [...(bySource.get(r.source) ?? []), r]);
    byKey.set(k, bySource);
  }
  const dup = new Set<number>();
  for (const bySource of byKey.values()) {
    if (bySource.size < 2) continue;
    let winner: string | null = null;
    for (const [src, list] of bySource) if (!winner || list.length > bySource.get(winner)!.length) winner = src;
    for (const [src, list] of bySource) if (src !== winner) list.forEach((r) => dup.add(r.uid));
  }
  return dup;
}
