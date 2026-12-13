import "server-only";
import { getTranslations } from "next-intl/server";
import { detectIntent, detectRange, REMEMBER } from "@/lib/ai/local-intent";
import { addDays, weekdayOf } from "@/lib/dates";
import { youtubeSearchUrl } from "@/server/videos";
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

export async function localTurn(ctx: ToolContext, userText: string, mode: MentorMode): Promise<{ ok: true; text: string; toolsUsed: string[] }> {
  // Typed lookup exceeds TS instantiation depth for this large namespace; keys are covered by the i18n test.
  const t = (await getTranslations({ locale: ctx.locale as "ru", namespace: "ai.local" as never })) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const today = todayContext(ctx.timeZone);
  const used: string[] = [];
  const fmtDate = (d: string) => new Intl.DateTimeFormat(ctx.locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const intent = detectIntent(userText, mode);
  const out: string[] = [];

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
      const g = await tool<{ subject: string; target: number | null; year_grade: number | null; quarters: Record<string, { percent: number | null; grade: number | null; entries: string[] }> }[] | { error: string }>(ctx, "get_grades", {}, used);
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
    case "search": {
      const k = await tool<{ knowledge: { title: string; objective: string | null; text: string; source: string; source_url: string | null }[]; materials: { title: string; url: string | null }[] }>(ctx, "search_knowledge", { query: userText.slice(0, 200), subject: null, quarter: null }, used);
      const kn = k?.knowledge ?? [];
      const mats = k?.materials ?? [];
      if (kn.length + mats.length > 0) {
        out.push(t("foundTitle"));
        for (const h of kn.slice(0, 3)) {
          out.push("", `▸ ${h.title}${h.objective ? ` (${h.objective})` : ""}`, h.text.slice(0, 600).trim() + (h.text.length > 600 ? "…" : ""), `${t("source")}: ${h.source}${h.source_url ? ` — ${h.source_url}` : ""}`);
        }
        if (mats.length) out.push("", t("materials"), ...mats.slice(0, 4).map((m) => `• ${m.title}${m.url ? ` — ${m.url}` : ""}`));
      } else {
        const wiki = await wikiSummary(userText, ctx.locale);
        out.push(...(wiki ? [t("wikiTitle", { title: wiki.title }), wiki.text, `${t("source")}: ${wiki.url}`] : [t("notFound")]));
      }
      out.push("", `${t("video")}: ${youtubeSearchUrl(userText.slice(0, 120))}`);
      break;
    }
  }
  out.push("", t("footer"));
  return { ok: true, text: out.join("\n"), toolsUsed: [...new Set(used)] };
}

/**
 * Free fallback when our knowledge base has nothing: the intro of the best Wikipedia
 * article in the student's language. Only the question text is sent, never personal data.
 */
async function wikiSummary(query: string, locale: string): Promise<{ title: string; text: string; url: string } | null> {
  const lang = ["ru", "kk", "en"].includes(locale) ? locale : "ru";
  const params = new URLSearchParams({ action: "query", generator: "search", gsrsearch: query.slice(0, 120), gsrlimit: "1", prop: "extracts", exintro: "1", explaintext: "1", exchars: "900", format: "json", formatversion: "2" });
  try {
    const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params}`, { headers: { "User-Agent": "NISPulse/1.0 (education app)" }, signal: AbortSignal.timeout(5000), next: { revalidate: 86400 } });
    if (!res.ok) return null;
    const page = ((await res.json()) as { query?: { pages?: { title?: string; extract?: string }[] } }).query?.pages?.[0];
    if (!page?.title || !page.extract?.trim()) return null;
    return { title: page.title, text: page.extract.trim(), url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}` };
  } catch {
    return null;
  }
}
