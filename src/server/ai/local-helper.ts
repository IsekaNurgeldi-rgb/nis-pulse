import "server-only";
import { getTranslations } from "next-intl/server";
import { detectAction, detectIntent, detectRange, matchTask, REMEMBER } from "@/lib/ai/local-intent";
import { addDays, weekdayOf } from "@/lib/dates";
import type { MentorMode } from "./agent";
import { runTool, todayContext, type ToolContext } from "./tools";

/**
 * Free Pulse helper used while no AI model is connected. Deterministic: it reads
 * the student's own data through the same RLS-bound tools as the AI and answers
 * from templates. No text leaves our server, nothing is invented.
 */
type Lesson = { weekday: number; period: number; start: string; end: string; subject: string; room: string | null };
type Assessment = { kind: string; date: string; start: string | null; subject: string; title: string | null };

async function tool<T>(ctx: ToolContext, name: string, input: unknown, used: string[]): Promise<T | null> {
  used.push(name);
  const r = await runTool(ctx, name, input);
  if (!r.ok) return null;
  return JSON.parse(r.content) as T;
}

export async function localTurn(ctx: ToolContext, userText: string, mode: MentorMode, force?: "grades"): Promise<{ ok: true; text: string; toolsUsed: string[] }> {
  // Typed lookup exceeds TS instantiation depth for this large namespace; keys are covered by the i18n test.
  const t = (await getTranslations({ locale: ctx.locale as "ru", namespace: "ai.local" as never })) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const today = todayContext(ctx.timeZone);
  const used: string[] = [];
  const fmtDate = (d: string) => new Intl.DateTimeFormat(ctx.locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const out: string[] = [];
  const fmtWhen = (date: string | null, time: string | null) => [date ? fmtDate(date) : null, time].filter(Boolean).join(", ");

  // Changes first: "добавь задачу …", "запиши в дневник …", "напомни …", "сделал …".
  const action = detectAction(userText, today);
  if (action) {
    switch (action.type) {
      case "task": {
        const r = await tool<{ created?: boolean }>(ctx, "create_task", { title: action.title.slice(0, 200), due_date: action.date }, used);
        out.push(r?.created ? t("taskCreated", { title: action.title, when: action.date ? ` — ${fmtDate(action.date)}` : "" }).replace("..", ".") : t("actionFailed"));
        break;
      }
      case "diary": {
        const r = await tool<{ created?: boolean }>(ctx, "create_diary_entry", { kind: action.date ? "event" : "note", title: action.title.slice(0, 200), date: action.date, time: action.time, remind_minutes_before: null }, used);
        out.push(r?.created ? t("diaryCreated", { title: action.title, when: action.date ? ` — ${fmtWhen(action.date, action.time)}` : "" }).replace("..", ".") : t("actionFailed"));
        break;
      }
      case "reminder": {
        const time = action.time ?? "18:00";
        // No date: today if that time is still ahead, otherwise tomorrow.
        const nowHm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: ctx.timeZone }).format(new Date());
        const date = action.date ?? (time > nowHm ? today : addDays(today, 1));
        const r = await tool<{ created?: boolean; error?: string }>(ctx, "create_reminder", { title: action.title.slice(0, 200), date, time, recurrence: "none" }, used);
        out.push(r?.created ? t("reminderSet", { title: action.title, when: fmtWhen(date, time) }) : r?.error ? t("reminderPast") : t("actionFailed"));
        break;
      }
      case "done": {
        const list = (await tool<{ id: string; kind: string; title: string; subject: string | null; due: string | null }[]>(ctx, "get_tasks", {}, used)) ?? [];
        const hit = matchTask(action.query, list);
        if (!hit) {
          out.push(t("taskNotFound"));
          if (list.length) out.push(...list.slice(0, 6).map((x) => `• ${x.title}${x.subject ? ` (${x.subject})` : ""}`));
          break;
        }
        const r = await tool<{ updated?: boolean }>(ctx, "complete_task", { task_id: hit.id, kind: hit.kind === "class" ? "class" : "personal", done: true }, used);
        out.push(r?.updated ? t("taskDone", { title: hit.title }) : t("actionFailed"));
        break;
      }
    }
    out.push("", t("footer"));
    return { ok: true, text: out.join("\n"), toolsUsed: [...new Set(used)] };
  }

  const intent = force ?? detectIntent(userText, mode);

  const assessmentsLines = (list: Assessment[]) => list.map((a) => `• ${fmtDate(a.date)}${a.start ? `, ${a.start}` : ""} — ${a.kind} ${a.subject}${a.title ? `: ${a.title}` : ""}`);

  switch (intent) {
    case "remember": {
      const fact = userText.replace(REMEMBER, "").trim();
      if (fact.length < 3) { out.push(t("rememberEmpty")); break; }
      const r = await tool<{ saved?: boolean; error?: string }>(ctx, "remember", { fact: fact.slice(0, 300) }, used);
      out.push(r?.saved ? t("remembered", { fact: fact.slice(0, 300) }) : t("memoryFull"));
      break;
    }
    case "schedule": {
      const range = detectRange(userText, today);
      const s = await tool<{ weekly_lessons: Lesson[]; assessments: Assessment[]; schedule_connected: boolean; error?: string }>(ctx, "get_schedule", { from: range.from, to: range.to }, used);
      if (!s || s.error || !s.schedule_connected) { out.push(t("noSchedule")); break; }
      const days = range.single ? [range.from] : Array.from({ length: 7 }, (_, i) => addDays(range.from, i));
      for (const d of days) {
        const lessons = s.weekly_lessons.filter((l) => l.weekday === weekdayOf(d)).sort((a, b) => a.period - b.period);
        const tests = s.assessments.filter((a) => a.date === d);
        if (!range.single && lessons.length === 0 && tests.length === 0) continue;
        out.push(`${fmtDate(d)}:`);
        if (lessons.length === 0) out.push(`  ${t("noLessons")}`);
        for (const l of lessons) out.push(`  ${l.start}–${l.end} ${l.subject}${l.room ? ` (${l.room})` : ""}`);
        for (const a of tests) out.push(`  ⚑ ${a.kind} ${a.subject}${a.start ? `, ${a.start}` : ""}${a.title ? `: ${a.title}` : ""}`);
      }
      if (out.length === 0) out.push(t("noLessonsRange"));
      break;
    }
    case "assessments": {
      const s = await tool<{ assessments: Assessment[]; error?: string }>(ctx, "get_schedule", { from: today, to: addDays(today, 31) }, used);
      const list = (s?.assessments ?? []).sort((a, b) => a.date.localeCompare(b.date));
      if (list.length === 0) { out.push(t("noAssessments")); break; }
      out.push(t("assessmentsTitle"), ...assessmentsLines(list.slice(0, 12)));
      out.push("", t("prepareHint"));
      break;
    }
    case "grades": {
      const g = await tool<{ subject: string; target: number | null; year_grade: number | null; quarters: Record<string, { percent: number | null; grade: number | null; entries: string[]; soch_needed?: { status?: Record<string, { status: string; percent?: number }> } }> }[] | { error: string }>(ctx, "get_grades", {}, used);
      if (!g || !Array.isArray(g)) { out.push(t("noPersonalization")); break; }
      const rows = g
        .map((s) => {
          const q = Object.entries(s.quarters).filter(([, v]) => v.percent !== null).sort(([a], [b]) => Number(b) - Number(a))[0];
          return q ? { s, q: Number(q[0]), v: q[1] } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (rows.length === 0) { out.push(t("noGrades")); break; }
      out.push(t("gradesTitle"));
      for (const { s, q, v } of rows) {
        const low = s.target !== null && v.grade !== null && v.grade < s.target;
        out.push(`• ${s.subject}: ${v.grade ?? "—"} (${Math.round(v.percent!)}%), ${t("quarterShort", { n: q })}${s.target ? ` · ${t("target", { n: s.target })}` : ""}${low ? " ⚠" : ""}`);
        // Exact СОЧ needed for a 5 / 4 (official formula), never guessed.
        const st = v.soch_needed?.status;
        if (st) {
          const part = (m: 5 | 4) => {
            const r = st[m];
            return !r ? null : r.status === "needs" ? t("sochNeeds", { mark: m, n: r.percent! }) : r.status === "reached" ? t("sochReached", { mark: m }) : r.status === "impossible" ? t("sochImpossible", { mark: m }) : null;
          };
          const parts = [part(5), part(4)].filter(Boolean);
          if (parts.length) out.push(`  ${parts.join("; ")}`);
        }
      }
      const weak = rows.filter((r) => (r.v.percent ?? 100) < 65).map((r) => r.s.subject);
      if (weak.length) out.push("", t("weakHint", { list: weak.join(", ") }));
      out.push("", t("gradesHint"));
      break;
    }
    case "tasks": {
      const list = (await tool<{ kind: string; title: string; subject: string | null; due: string | null }[]>(ctx, "get_tasks", {}, used)) ?? [];
      if (list.length === 0) { out.push(t("noTasks")); break; }
      out.push(t("tasksTitle"));
      for (const x of [...list].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999")).slice(0, 15)) {
        out.push(`• ${x.title}${x.subject ? ` (${x.subject})` : ""}${x.due ? ` — ${fmtDate(x.due)}${x.due < today ? ` ⚠ ${t("overdue")}` : ""}` : ""}`);
      }
      break;
    }
    case "plan": {
      const p = await tool<{ today_plan?: { subject: string; assessment: string; assessment_date: string; topic: string | null; minutes: number }[]; error?: string }>(ctx, "get_study_progress", {}, used);
      const items = p?.today_plan ?? [];
      if (items.length) {
        out.push(t("planTitle"));
        for (const i of items) out.push(`• ${i.subject}${i.topic ? `: ${i.topic}` : ""} — ${i.minutes} ${t("min")} (${i.assessment} ${fmtDate(i.assessment_date)})`);
      } else {
        const s = await tool<{ assessments: Assessment[] }>(ctx, "get_schedule", { from: today, to: addDays(today, 31) }, used);
        const next = (s?.assessments ?? []).sort((a, b) => a.date.localeCompare(b.date))[0];
        out.push(next ? t("noPlanNext", { what: `${next.kind} ${next.subject}`, date: fmtDate(next.date) }) : t("noPlan"));
      }
      out.push("", t("prepareHint"));
      break;
    }
    case "help":
      out.push(t("help"));
      break;
    case "focus": {
      out.push(t("focusTips"));
      const list = (await tool<{ title: string; subject: string | null; due: string | null }[]>(ctx, "get_tasks", {}, used)) ?? [];
      const soon = list.filter((x) => x.due && x.due <= addDays(today, 1)).slice(0, 3);
      if (soon.length) out.push("", t("focusStartWith"), ...soon.map((x) => `• ${x.title}${x.subject ? ` (${x.subject})` : ""}`));
      out.push("", t("focusLink"));
      break;
    }
    case "check": {
      const p = await tool<{ topics?: { subject: string; topic: string; level: string }[]; error?: string }>(ctx, "get_study_progress", {}, used);
      const topics = (p?.topics ?? []).filter((x) => x.level === "needs_review" || x.level === "getting_there").slice(0, 3);
      out.push(t("checkIntro"));
      if (topics.length) out.push("", t("checkTopics"), ...topics.map((x) => `• ${x.subject}: ${x.topic}`));
      out.push("", t("checkSteps"));
      break;
    }
  }
  out.push("", t("footer"));
  return { ok: true, text: out.join("\n"), toolsUsed: [...new Set(used)] };
}
