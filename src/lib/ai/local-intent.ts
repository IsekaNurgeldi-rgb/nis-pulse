import { addDays, weekdayOf } from "@/lib/dates";
import type { MentorMode } from "@/server/ai/agent";

/** Intent and date detection for the free Pulse helper (ru/kk/en keywords). */
export type Intent = "remember" | "schedule" | "assessments" | "grades" | "tasks" | "plan" | "focus" | "check" | "help";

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
  if (mode === "focus") return "focus";
  if (mode === "check") return "check";
  if (mode === "plan") return has(ws, P.assessments) ? "assessments" : "plan";
  if (has(ws, P.plan)) return "plan";
  if (has(ws, P.grades) && !has(ws, ["расписан", "кесте", "schedule"])) return "grades";
  if (has(ws, P.assessments)) return "assessments";
  if (has(ws, P.tasks)) return "tasks";
  if (has(ws, P.schedule) || has(ws, [...DAY.today, ...DAY.tomorrow, ...DAY.week, ...WEEKDAYS.flat()])) return "schedule";
  if (has(ws, ["фокус", "сосредоточ", "концентр", "отвлека", "мотивац", "лень", "focus", "distract", "зейін"])) return "focus";
  if (has(ws, ["проверь", "провер", "тексер", "quiz", "test me"])) return "check";
  // Pulse AI does not explain topics (owner's decision): anything else gets the list of what it can do.
  return "help";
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

/** A change the free helper can make without a model: "добавь задачу …", "напомни …", "сделал …". */
export type LocalAction =
  | { type: "task"; title: string; date: string | null }
  | { type: "diary"; title: string; date: string | null; time: string | null }
  | { type: "reminder"; title: string; date: string | null; time: string | null }
  | { type: "done"; query: string };

const ACTIONS: { type: LocalAction["type"]; re: RegExp }[] = [
  { type: "diary", re: /^\s*(?:добавь|запиши|внеси|занеси|add|put|күнделікке\s+(?:жаз|қос)\p{L}*)\s+(?:в\s+(?:мой\s+)?дневник|to\s+(?:my\s+)?diary|in\s+(?:my\s+)?diary)?[\s:,—-]*(.+)$/iu },
  { type: "task", re: /^\s*(?:добавь|создай|поставь|запиши|add|create|тапсырма\s+(?:қос|жаса)\p{L}*)\s*(?:мне\s+)?(?:задачу|задание|дз|туду|a\s+task|task|todo)?[\s:,—-]*(.+)$/iu },
  { type: "reminder", re: /^\s*(?:напомни(?:ть)?(?:\s+мне)?|remind\s+me(?:\s+to)?|еске\s+сал\p{L}*)[\s:,—-]*(.+)$/iu },
  { type: "done", re: /^\s*(?:я\s+)?(?:сделал[аи]?|выполнил[аи]?|закончил[аи]?|отметь(?:\s+как\s+(?:выполненн|сделанн)\p{L}*)?|i\s+(?:did|finished|have\s+done)|mark(?:\s+as\s+done)?|done|орындадым|бітірдім)[\s:,—-]*(?:задачу|задание|дз|task)?[\s:,—-]*(.+)$/iu },
];
const DIARY_WORD = /(дневник|diary|күнделік)/iu;
const TASK_WORD = /^\s*(?:добавь|создай|поставь|запиши|add|create)\s*(?:мне\s+)?(?:задачу|задание|дз|туду|a\s+task|task|todo)(?!\p{L})/iu;

const MONTHS: string[][] = [
  ["январ", "қаңтар", "jan"], ["феврал", "ақпан", "feb"], ["март", "наурыз", "mar"], ["апрел", "сәуір", "apr"],
  ["мая", "май", "мамыр", "may"], ["июн", "маусым", "jun"], ["июл", "шілде", "jul"], ["август", "тамыз", "aug"],
  ["сентябр", "қыркүйек", "sep"], ["октябр", "қазан", "oct"], ["ноябр", "қараша", "nov"], ["декабр", "желтоқсан", "dec"],
];

const pad = (n: number) => String(n).padStart(2, "0");

/** The nearest date on or after today for a day and month (next year when it has passed). */
function dayMonth(day: number, month: number, today: string): string | null {
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  const y = Number(today.slice(0, 4));
  const d = `${y}-${pad(month)}-${pad(day)}`;
  return d < today ? `${y + 1}-${pad(month)}-${pad(day)}` : d;
}

/** Pulls a date and a time out of free text and returns the rest as the title. */
export function extractWhen(text: string, today: string): { rest: string; date: string | null; time: string | null } {
  let rest = ` ${text} `;
  let date: string | null = null;
  let time: string | null = null;

  // "18:30" anywhere; "18.30" only after "в"/"at" (otherwise it is a date like 20.12).
  const t1 = rest.match(/(?:\s(?:в|к|at|by|сағат)\s*)?\s([01]?\d|2[0-3]):([0-5]\d)(?=[\s,.!?]|$)/iu) ?? rest.match(/\s(?:в|at)\s+([01]?\d|2[0-3])\.([0-5]\d)(?=[\s,!?]|$)/iu);
  if (t1) { time = `${pad(Number(t1[1]))}:${t1[2]}`; rest = rest.replace(t1[0], " "); }
  if (!time) {
    const t2 = rest.match(/\s(?:в|at)\s+(\d{1,2})\s*(?:час(?:ов|а)?|ч|pm|am)?(?=[\s,.!?]|$)/iu);
    if (t2 && Number(t2[1]) <= 23) {
      let h = Number(t2[1]);
      if (/pm/i.test(t2[0]) && h < 12) h += 12;
      time = `${pad(h)}:00`;
      rest = rest.replace(t2[0], " ");
    }
  }
  const dm = rest.match(/\s(?:на|к|до|by|on)?\s*(\d{1,2})\.(\d{1,2})(?:\.\d{2,4})?(?=[\s,.!?]|$)/iu);
  if (dm) { date = dayMonth(Number(dm[1]), Number(dm[2]), today); rest = rest.replace(dm[0], " "); }
  if (!date) {
    const m = rest.match(/\s(?:на|к|до|by|on)?\s*(\d{1,2})\s+(\p{L}+)/iu);
    const mi = m ? MONTHS.findIndex((ps) => ps.some((p) => m[2].toLowerCase().startsWith(p))) : -1;
    if (m && mi >= 0) { date = dayMonth(Number(m[1]), mi + 1, today); rest = rest.replace(m[0], " "); }
  }
  if (!date) {
    const rel: [string[], number][] = [[DAY.dayAfter, 2], [DAY.tomorrow, 1], [DAY.today, 0]];
    for (const [ps, n] of rel) {
      const re = new RegExp(`\\s(?:на\\s+|к\\s+|до\\s+)?(?:${ps.join("|")})\\p{L}*`, "iu");
      if (re.test(rest)) { date = addDays(today, n); rest = rest.replace(re, " "); break; }
    }
  }
  if (!date) {
    for (let i = 0; i < WEEKDAYS.length; i++) {
      const re = new RegExp(`\\s(?:в|во|на|к|до|on|by)?\\s*(?:${WEEKDAYS[i].join("|")})\\p{L}*`, "iu");
      if (re.test(rest)) {
        const delta = (i + 1 - weekdayOf(today) + 7) % 7;
        date = addDays(today, delta === 0 ? 7 : delta);
        rest = rest.replace(re, " ");
        break;
      }
    }
  }
  rest = rest.replace(/\s+/g, " ").replace(/^[\s:,—-]+|[\s:,—-]+$/g, "").replace(/^(?:что|чтобы|to)\s+/iu, "").trim();
  return { rest, date, time };
}

export function detectAction(text: string, today: string): LocalAction | null {
  if (text.length > 300 || text.includes("?")) return null;
  for (const { type, re } of ACTIONS) {
    const m = text.match(re);
    if (!m) continue;
    if (type === "diary" && !DIARY_WORD.test(text)) continue;
    if (type === "task" && !TASK_WORD.test(text) && !/тапсырма/iu.test(text)) continue;
    if (type === "done") {
      const query = m[1].trim();
      return query.length >= 2 ? { type, query } : null;
    }
    const w = extractWhen(m[1], today);
    if (w.rest.length < 2) return null;
    const title = w.rest.charAt(0).toUpperCase() + w.rest.slice(1);
    if (type === "task") return { type, title, date: w.date };
    return { type, title, date: w.date, time: w.time };
  }
  return null;
}

/** Best open task for "сделал алгебру": most shared words with the title. */
export function matchTask<T extends { title: string; subject: string | null }>(query: string, tasks: T[]): T | null {
  const q = words(query).filter((w) => w.length > 2);
  let best: T | null = null;
  let score = 0;
  for (const t of tasks) {
    const tw = words(`${t.title} ${t.subject ?? ""}`);
    const s = q.filter((w) => tw.some((x) => x.startsWith(w.slice(0, Math.max(4, w.length - 2))) || w.startsWith(x.slice(0, Math.max(4, x.length - 2))))).length;
    if (s > score) { score = s; best = t; }
  }
  return score > 0 ? best : null;
}
