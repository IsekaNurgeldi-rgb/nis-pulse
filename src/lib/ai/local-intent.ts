import { addDays, weekdayOf } from "@/lib/dates";
import type { MentorMode } from "@/server/ai/agent";

/** Intent and date detection for the free Pulse helper (ru/kk/en keywords). */
export type Intent = "remember" | "schedule" | "assessments" | "grades" | "tasks" | "plan" | "help" | "search";

const words = (s: string) => s.toLowerCase().replace(/ё/g, "е").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const has = (ws: string[], prefixes: string[]) => ws.some((w) => prefixes.some((p) => w.startsWith(p)));

export const REMEMBER = /^\s*(запомни(?:ть)?|есте сақта|есіңде сақта|remember)(?!\p{L})[\s:,—-]*/iu;
const P = {
  assessments: ["сор", "соч", "бжб", "тжб", "суммат", "exam", "summative", "контрольн"],
  grades: ["оцен", "балл", "бага", "баға", "grade", "mark", "четверт", "тоқсан", "токсан", "средн", "успева", "score", "quarter"],
  tasks: ["домаш", "дз", "задан", "задач", "тапсырм", "homework", "task", "todo"],
  plan: ["план", "подготов", "жоспар", "дайында", "plan", "prepar", "повтор"],
  schedule: ["расписан", "урок", "пары", "сабақ", "сабак", "кесте", "schedule", "lesson", "timetable", "class"],
};
const HELP_WORDS = ["привет", "сәлем", "салем", "hello", "hi", "hey", "help", "помощь", "көмек", "умеешь", "можешь"];
const DAY = {
  today: ["сегодн", "бүгін", "бугин", "today"],
  dayAfter: ["послезавтр", "бүрсігүні", "бурсигуни"],
  tomorrow: ["завтр", "ертең", "ертен", "tomorrow"],
  week: ["недел", "апта", "week"],
};
const WEEKDAYS: string[][] = [
  ["понедельн", "дүйсенбі", "дуйсенби", "monday"],
  ["вторн", "сейсенбі", "сейсенби", "tuesday"],
  ["среда", "среду", "сәрсенбі", "сарсенби", "wednesday"],
  ["четверг", "бейсенбі", "бейсенби", "thursday"],
  ["пятниц", "жұма", "жума", "friday"],
  ["суббот", "сенбі", "сенби", "saturday"],
  ["воскрес", "жексенбі", "жексенби", "sunday"],
];

export function detectIntent(text: string, mode: MentorMode = "chat"): Intent {
  if (REMEMBER.test(text)) return "remember";
  const ws = words(text);
  if (mode === "plan" || mode === "prep_sor" || mode === "prep_soch") return has(ws, P.assessments) || mode !== "plan" ? "assessments" : "plan";
  if (mode === "explain" || mode === "check" || mode === "step_by_step" || mode === "test" || mode === "mistakes") return "search";
  if (has(ws, P.plan)) return "plan";
  if (has(ws, P.grades) && !has(ws, ["расписан", "кесте", "schedule"])) return "grades";
  if (has(ws, P.assessments)) return "assessments";
  if (has(ws, P.tasks)) return "tasks";
  if (has(ws, P.schedule) || has(ws, [...DAY.today, ...DAY.tomorrow, ...DAY.week, ...WEEKDAYS.flat()])) return "schedule";
  if (ws.length <= 4 && ws.some((w) => HELP_WORDS.includes(w) || w.startsWith("здравств"))) return "help";
  return "search";
}

/** Which days the question is about: a single date or the next 7 days. */
export function detectRange(text: string, today: string): { from: string; to: string; single: boolean } {
  const ws = words(text);
  if (has(ws, DAY.dayAfter)) return { from: addDays(today, 2), to: addDays(today, 2), single: true };
  if (has(ws, DAY.tomorrow)) return { from: addDays(today, 1), to: addDays(today, 1), single: true };
  const wd = WEEKDAYS.findIndex((ps) => has(ws, ps));
  if (wd >= 0) {
    const delta = (wd + 1 - weekdayOf(today) + 7) % 7;
    const d = addDays(today, delta);
    return { from: d, to: d, single: true };
  }
  if (has(ws, DAY.week)) return { from: today, to: addDays(today, 6), single: false };
  if (has(ws, DAY.today)) return { from: today, to: today, single: true };
  return { from: today, to: addDays(today, 6), single: false };
}
