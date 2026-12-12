/**
 * Home-page mentor advice from the student's real data. Pure and deterministic:
 * the same data always gives the same advice, so nothing is regenerated on a
 * page refresh, and every sentence can be traced to a record.
 */
import { daysBetween } from "../dates";
import { masteryLevel, masteryScore, type MasteryInput } from "./mastery";

export type RecAssessment = { id: string; href: string; subject: string; kind: "sor" | "soch"; date: string; topicsCount: number; hasPlan: boolean };
export type RecPlanItem = { id: string; topic: string; minutes: number; format: string; assessment: { subject: string; kind: "sor" | "soch"; date: string } };
export type RecMastery = MasteryInput & { topic: string; subject: string; nextReviewOn: string | null; updatedAt: string };

export type Recommendation =
  | { kind: "plan_today"; href: string; params: { subject: string; kind: "sor" | "soch"; days: number; topic: string; minutes: number; more: number } }
  | { kind: "make_plan"; href: string; params: { subject: string; kind: "sor" | "soch"; days: number } }
  | { kind: "add_topics"; href: string; params: { subject: string; kind: "sor" | "soch"; days: number } }
  | { kind: "review_due"; href: string; params: { topic: string; subject: string } }
  | { kind: "strong_then"; href: string; params: { strong: string; next: string; subject: string } }
  | { kind: "busy_day"; href: string; params: { count: number } }
  | { kind: "diagnostic"; href: string; params: Record<string, never> }
  | { kind: "no_data"; href: string; params: Record<string, never> };

export function recommend(input: {
  today: string;
  assessments: RecAssessment[];
  todayItems: RecPlanItem[];
  mastery: RecMastery[];
  tasksDueToday: number;
  personalization: boolean;
}): Recommendation[] {
  const out: Recommendation[] = [];
  const soon = input.assessments.filter((a) => daysBetween(input.today, a.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));

  const first = input.todayItems.filter((i) => i.format !== "rest")[0] ?? input.todayItems[0];
  if (first) {
    out.push({
      kind: "plan_today",
      href: `/focus?item=${first.id}`,
      params: { subject: first.assessment.subject, kind: first.assessment.kind, days: daysBetween(input.today, first.assessment.date), topic: first.topic, minutes: first.minutes, more: input.todayItems.length - 1 },
    });
  }

  for (const a of soon.filter((x) => daysBetween(input.today, x.date) <= 14)) {
    if (out.length >= 3) break;
    if (a.hasPlan) continue;
    const days = daysBetween(input.today, a.date);
    out.push(a.topicsCount === 0 ? { kind: "add_topics", href: a.href, params: { subject: a.subject, kind: a.kind, days } } : { kind: "make_plan", href: a.href, params: { subject: a.subject, kind: a.kind, days } });
  }

  if (input.personalization && out.length < 3) {
    const scored = input.mastery.map((m) => ({ ...m, score: masteryScore(m) }));
    const due = scored.filter((m) => m.nextReviewOn && m.nextReviewOn <= input.today && masteryLevel(m.score) !== "confident").sort((a, b) => (a.score ?? 0.5) - (b.score ?? 0.5))[0];
    if (due) out.push({ kind: "review_due", href: "/prepare", params: { topic: due.topic, subject: due.subject } });
    if (out.length < 3) {
      const strong = scored.filter((m) => m.practiceTotal >= 3 && masteryLevel(m.score) === "confident").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      const next = strong && scored.filter((m) => m.subject === strong.subject && m.topic !== strong.topic && masteryLevel(m.score) !== "confident").sort((a, b) => (a.score ?? 0.5) - (b.score ?? 0.5))[0];
      if (strong && next && next.topic !== due?.topic) out.push({ kind: "strong_then", href: "/prepare", params: { strong: strong.topic, next: next.topic, subject: strong.subject } });
    }
  }

  if (out.length < 3 && input.tasksDueToday >= 2) out.push({ kind: "busy_day", href: "/tasks", params: { count: input.tasksDueToday } });
  if (out.length === 0) out.push(soon.length > 0 ? { kind: "diagnostic", href: soon[0].href, params: {} } : { kind: "no_data", href: "/schedule", params: {} });
  return out.slice(0, 3);
}
