/**
 * Deterministic preparation planner. It spreads the topics of one СОР/СОЧ over
 * the days left, puts the least known topics first, repeats them with spacing
 * (learn → practice → recall), keeps the day within the student's time budget
 * and leaves the last day light. No AI is needed; the same inputs give the
 * same plan.
 */
import { addDays, daysBetween } from "../dates";

export type PlanFormat = "learn" | "review" | "recall" | "practice" | "test" | "rest";
export type PlanPriority = "low" | "normal" | "high";
export type PlanTopic = { title: string; mastery: number | null; weak?: boolean };
export type PlannedItem = { day: string; sortOrder: number; topic: string; format: PlanFormat; priority: PlanPriority; minutes: number };

export const FORMAT_MINUTES: Record<PlanFormat, number> = { learn: 30, review: 25, recall: 15, practice: 25, test: 20, rest: 15 };
/** At most this many study blocks a day, whatever the budget. */
const MAX_BLOCKS = 4;

export function need(t: PlanTopic): number {
  const base = t.mastery === null ? 0.6 : 1 - t.mastery;
  return t.weak ? Math.max(base, 0.8) : base;
}

export function priorityOf(n: number): PlanPriority {
  return n >= 0.6 ? "high" : n >= 0.3 ? "normal" : "low";
}

/** The study sessions a topic needs, in order. */
function touches(t: PlanTopic): PlanFormat[] {
  const n = need(t);
  if (n >= 0.6) return [t.mastery === null && !t.weak ? "review" : "learn", "practice", "recall"];
  if (n >= 0.3) return ["review", "recall"];
  if (n >= 0.15) return ["recall"];
  return [];
}

export type PlanInput = {
  today: string;
  assessmentDate: string;
  topics: PlanTopic[];
  dailyMinutes: number;
  /** Days the student marked as busy (other assessments): only half the budget. */
  busyDays?: string[];
};

export type PlanResult = { items: PlannedItem[]; needsTopics: boolean; dropped: number };

export function buildPlan(input: PlanInput): PlanResult {
  const topics = dedupe(input.topics).sort((a, b) => need(b) - need(a));
  if (topics.length === 0) return { items: [], needsTopics: true, dropped: 0 };
  const daysLeft = daysBetween(input.today, input.assessmentDate);
  if (daysLeft < 0) return { items: [], needsTopics: false, dropped: 0 };

  // Assessment today: one short recall of the most important topics.
  if (daysLeft === 0) {
    return {
      items: topics.slice(0, 2).map((t, i) => ({ day: input.today, sortOrder: i, topic: t.title, format: "recall", priority: priorityOf(need(t)), minutes: FORMAT_MINUTES.recall })),
      needsTopics: false,
      dropped: Math.max(0, topics.length - 2),
    };
  }

  const days = Array.from({ length: daysLeft }, (_, i) => addDays(input.today, i));
  const lastDay = days[days.length - 1];
  const studyDays = days.length > 1 ? days.slice(0, -1) : days;
  const budget = (d: string) => {
    const base = input.busyDays?.includes(d) ? Math.floor(input.dailyMinutes / 2) : input.dailyMinutes;
    return d === lastDay && days.length > 1 ? Math.min(base, 30) : base;
  };
  const used = new Map<string, { minutes: number; blocks: number }>();
  const items: PlannedItem[] = [];
  let dropped = 0;
  const fits = (d: string, minutes: number) => {
    const u = used.get(d) ?? { minutes: 0, blocks: 0 };
    return u.blocks < MAX_BLOCKS && u.minutes + minutes <= Math.max(budget(d), FORMAT_MINUTES.recall);
  };
  const put = (d: string, topic: string, format: PlanFormat, priority: PlanPriority) => {
    const u = used.get(d) ?? { minutes: 0, blocks: 0 };
    const minutes = FORMAT_MINUTES[format];
    used.set(d, { minutes: u.minutes + minutes, blocks: u.blocks + 1 });
    items.push({ day: d, sortOrder: u.blocks, topic, format, priority, minutes });
  };

  // No evidence about any topic yet: start with a short self-check so the plan can adapt.
  if (topics.every((t) => t.mastery === null && !t.weak) && studyDays.length >= 2) put(studyDays[0], topics.slice(0, 4).map((t) => t.title).join(", ").slice(0, 200), "test", "high");

  // First touches spread from the start, later touches spaced by at least one day.
  const queue = topics.map((t) => ({ t, steps: touches(t), earliest: 0 }));
  for (let round = 0; round < 3; round++) {
    for (const q of queue) {
      const format = q.steps[round];
      if (!format) continue;
      const priority = priorityOf(need(q.t));
      let placed = false;
      for (let i = Math.max(q.earliest, 0); i < studyDays.length; i++) {
        if (fits(studyDays[i], FORMAT_MINUTES[format])) {
          put(studyDays[i], q.t.title, format, priority);
          q.earliest = i + (round === 0 ? 2 : 1);
          placed = true;
          break;
        }
      }
      if (!placed) {
        dropped++;
        q.steps = q.steps.slice(0, round);
      }
    }
  }

  // Last day: short review of the top topics and rest.
  if (days.length > 1) put(lastDay, topics.slice(0, 3).map((t) => t.title).join(", ").slice(0, 200), "rest", "normal");
  items.sort((a, b) => a.day.localeCompare(b.day) || a.sortOrder - b.sortOrder);
  return { items, needsTopics: false, dropped };
}

function dedupe(topics: PlanTopic[]) {
  const seen = new Map<string, PlanTopic>();
  for (const t of topics) {
    const k = t.title.trim().toLowerCase();
    if (!k) continue;
    const prev = seen.get(k);
    if (!prev || need(t) > need(prev)) seen.set(k, { ...t, title: t.title.trim().slice(0, 200) });
  }
  return [...seen.values()].slice(0, 20);
}
