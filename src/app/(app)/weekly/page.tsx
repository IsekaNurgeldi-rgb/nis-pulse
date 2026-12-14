import { AlertTriangle, BookOpenCheck, Check, CalendarClock, ChevronLeft, ChevronRight, ListChecks, NotebookPen, Timer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { academicYearStart } from "@/lib/academic-year";
import { addDays, localDate, startOfWeek } from "@/lib/dates";
import { weeklyHints } from "@/lib/weekly";
import { cn } from "@/lib/utils";
import { getDiary } from "@/server/diary";
import { getFocusStats } from "@/server/focus";
import { currentQuarter, getGrades } from "@/server/grades";
import { getPrepProgress } from "@/server/prepare";
import { getClassSchedule, prepareHref } from "@/server/schedule";
import { requireViewer } from "@/server/session";
import { getTasks } from "@/server/tasks";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("weekly") };
}

export default async function WeeklyPage({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const viewer = await requireViewer();
  const { w } = await searchParams;
  const offset = Math.max(-52, Math.min(0, Number.parseInt(w ?? "0", 10) || 0));
  const [t, format, locale] = await Promise.all([getTranslations("weekly"), getFormatter(), getLocale()]);
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const today = localDate(new Date(), tz);
  const from = addDays(startOfWeek(today), offset * 7);
  const to = addDays(from, 6);
  const prevFrom = addDays(from, -7);
  const classId = viewer.profile.classId;
  const userId = viewer.user.id;

  const [grades, tasks, focus, diary, schedule, prep] = await Promise.all([
    getGrades(userId, academicYearStart(new Date(`${from}T12:00:00Z`), tz), locale),
    getTasks(userId, classId, locale),
    getFocusStats(userId, locale, new Date(`${prevFrom}T00:00:00Z`)),
    getDiary(userId, from, to),
    classId ? getClassSchedule(userId, classId, locale, { from: addDays(to, 1), to: addDays(to, 14) }) : Promise.resolve(null),
    getPrepProgress(userId),
  ]);

  const inWeek = (d: string | null) => !!d && d >= from && d <= to;
  const newGrades = grades.flatMap((s) => ([1, 2, 3, 4] as const).flatMap((q) => s.quarters[q].entries.filter((e) => inWeek(e.date)).map((e) => ({ ...e, subject: s.name }))));
  const dueTasks = tasks.filter((x) => inWeek(x.dueDate));
  const overdue = tasks.filter((x) => !x.done && x.dueDate && x.dueDate < today);
  const sec = (a: string, b: string) => focus.filter((s) => { const d = localDate(s.startedAt, tz); return d >= a && d <= b; }).reduce((n, s) => n + (s.focusedSeconds ?? 0), 0);
  const focusMin = { thisWeek: Math.round(sec(from, to) / 60), lastWeek: Math.round(sec(prevFrom, addDays(from, -1)) / 60) };
  const bySubject = new Map<string, number>();
  for (const s of focus) if (inWeek(localDate(s.startedAt, tz))) bySubject.set(s.subject ?? t("noSubject"), (bySubject.get(s.subject ?? t("noSubject")) ?? 0) + (s.focusedSeconds ?? 0));
  const upcoming = (schedule?.assessments ?? []).slice(0, 8);
  const q = currentQuarter(to);
  const hints = weeklyHints({
    subjects: grades.map((s) => ({ name: s.name, target: s.target, current: s.quarters[q].result })),
    overdue: offset === 0 ? overdue.length : 0,
    upcomingSoch: offset === 0 ? upcoming.filter((a) => a.kind === "soch").map((a) => ({ id: a.id, subject: a.subject, date: a.date, prep: a.classAssessmentId ? prep.get(a.classAssessmentId) : undefined })) : [],
    focusMinutes: focusMin,
    activity: newGrades.length + dueTasks.filter((x) => x.done).length + focusMin.thisWeek + diary.dated.length,
  });
  const day = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  const delta = focusMin.thisWeek - focusMin.lastWeek;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("range", { from: day(from), to: day(to) })}
        action={
          <div className="flex items-center gap-2">
            <Link href={`/weekly?w=${offset - 1}`} className="rounded-control border border-border p-2 text-muted hover:text-text" aria-label={t("prev")}><ChevronLeft className="size-4" /></Link>
            {offset < 0 ? <Link href={offset === -1 ? "/weekly" : `/weekly?w=${offset + 1}`} className="rounded-control border border-border p-2 text-muted hover:text-text" aria-label={t("next")}><ChevronRight className="size-4" /></Link> : null}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { v: newGrades.length, l: t("stat.grades") },
          { v: dueTasks.length ? `${dueTasks.filter((x) => x.done).length}/${dueTasks.length}` : "—", l: t("stat.tasks") },
          { v: focusMin.thisWeek, l: t("stat.focus") },
          { v: diary.dated.length, l: t("stat.diary") },
        ].map((s) => (
          <Card key={s.l} className="p-4"><p className="text-2xl font-extrabold text-text">{s.v}</p><p className="text-xs text-muted">{s.l}</p></Card>
        ))}
      </div>

      <Card className="p-5">
        <CardHeader title={<span className="flex items-center gap-2"><AlertTriangle className="size-4 text-accent-ink" />{t("attention")}</span>} description={t("attentionHint")} />
        {hints.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t("allGood")}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {hints.map((h, i) => (
              <li key={i} className="rounded-field bg-warning-soft px-3 py-2 text-sm text-text">
                {h.kind === "below_target" && t("hint.belowTarget", { subject: h.subject, percent: h.percent, target: h.target })}
                {h.kind === "overdue" && <Link href="/tasks" className="underline-offset-2 hover:underline">{t("hint.overdue", { count: h.count })}</Link>}
                {h.kind === "soch_unprepared" && <Link href={`/prepare/${h.assessmentId}`} className="underline-offset-2 hover:underline">{t("hint.sochUnprepared", { subject: h.subject, date: day(h.date) })}</Link>}
                {h.kind === "focus_drop" && t("hint.focusDrop", { now: h.thisWeek, before: h.lastWeek })}
                {h.kind === "no_activity" && t("hint.noActivity")}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <CardHeader title={<span className="flex items-center gap-2"><BookOpenCheck className="size-4" />{t("grades")}</span>} />
          {newGrades.length === 0 ? (
            <EmptyState icon={<BookOpenCheck className="size-5" />} title={t("noGrades")} />
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {newGrades.map((g) => (
                <li key={g.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-text">{g.subject} <Badge>{g.kind === "soch" ? t("soch") : t("sor")}</Badge></span>
                  <span className="text-muted">{g.score}/{g.maxScore} · {Math.round((g.score / g.maxScore) * 100)}%</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader title={<span className="flex items-center gap-2"><Timer className="size-4" />{t("focus")}</span>} description={focusMin.lastWeek || focusMin.thisWeek ? t("focusDelta", { delta: (delta > 0 ? "+" : "") + delta }) : undefined} />
          {bySubject.size === 0 ? (
            <EmptyState icon={<Timer className="size-5" />} title={t("noFocus")} action={offset === 0 ? <Link href="/focus" className="text-sm font-semibold text-accent-ink">{t("openFocus")}</Link> : undefined} />
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {[...bySubject].sort((a, b) => b[1] - a[1]).map(([s, v]) => (
                <li key={s} className="flex justify-between"><span className="text-text">{s}</span><span className="text-muted">{t("min", { n: Math.round(v / 60) })}</span></li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader title={<span className="flex items-center gap-2"><ListChecks className="size-4" />{t("tasks")}</span>} />
          {dueTasks.length === 0 ? (
            <EmptyState icon={<ListChecks className="size-5" />} title={t("noTasks")} />
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {dueTasks.map((x) => (
                <li key={x.id} className="flex items-center gap-3 py-2 text-sm">
                  {x.done ? <Check className="size-4 shrink-0 text-accent-ink" aria-label={t("doneMark")} /> : <span className="size-4 shrink-0 rounded-full border border-border" aria-hidden />}
                  <span className={cn("min-w-0 flex-1 truncate", x.done ? "text-muted" : "text-text")}>{x.title}</span>
                  <span className="shrink-0 text-right text-muted">{x.subject ? `${x.subject} · ` : ""}{day(x.dueDate!)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader title={<span className="flex items-center gap-2"><CalendarClock className="size-4" />{t("upcoming")}</span>} description={t("upcomingHint")} />
          {!classId ? (
            <p className="mt-3 text-sm text-muted">{t("noClass")}</p>
          ) : upcoming.length === 0 ? (
            <EmptyState icon={<CalendarClock className="size-5" />} title={t("noUpcoming")} />
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {upcoming.map((a) => {
                const p = a.classAssessmentId ? prep.get(a.classAssessmentId) : undefined;
                return (
                  <li key={a.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={prepareHref(a)} className="text-text hover:underline">{a.subject} <Badge tone={a.kind === "soch" ? "warning" : "neutral"}>{a.kind === "soch" ? t("soch") : t("sor")}</Badge></Link>
                    <span className="text-muted">{day(a.date)}{p ? ` · ${t("prep", { done: p.done, total: p.total })}` : ""}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {diary.dated.length > 0 ? (
        <Card className="p-5">
          <CardHeader title={<span className="flex items-center gap-2"><NotebookPen className="size-4" />{t("diary")}</span>} />
          <ul className="mt-3 space-y-1 text-sm">
            {diary.dated.slice(0, 10).map((o) => (
              <li key={`${o.entry.id}-${o.date}`} className="flex justify-between"><span className="text-text">{o.entry.title}</span><span className="text-muted">{day(o.date)}</span></li>
            ))}
          </ul>
        </Card>
      ) : null}
      <p className="text-xs text-muted">{t("disclaimer")}</p>
    </div>
  );
}
