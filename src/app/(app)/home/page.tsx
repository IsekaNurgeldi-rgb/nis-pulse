import { CalendarDays, CalendarClock, ListChecks, Sprout, Target, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState, linkCardClass, StretchedLink } from "@/components/ui/card";
import { AcademicWeek } from "@/features/calendar/academic-week";
import { MentorCard } from "@/features/mentor/mentor-card";
import { UpcomingAssessments } from "@/features/mentor/upcoming-assessments";
import { LessonRow } from "@/features/schedule/schedule-items";
import { academicYearStart } from "@/lib/academic-year";
import { growthFraction, stageOf } from "@/lib/focus";
import { getCalendar } from "@/server/calendar";
import { getFocusState } from "@/server/focus";
import { getRecommendations } from "@/server/recommendations";
import { getUpcomingItems, upcomingRange } from "@/server/upcoming";
import { pickLocalized } from "@/i18n/localized";
import { addDays, daysBetween, hhmm, localDate, localTime, weekdayOf } from "@/lib/dates";
import { dayPart, hourIn } from "@/lib/time";
import { cn } from "@/lib/utils";
import { getClassSchedule } from "@/server/schedule";
import { requireViewer } from "@/server/session";
import { HomeTaskRow } from "@/features/tasks/task-ui";
import { getTasks } from "@/server/tasks";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("home") };
}

export default async function HomePage() {
  const viewer = await requireViewer();
  const [t, format, locale] = await Promise.all([getTranslations("home"), getFormatter(), getLocale()]);
  const { profile } = viewer;
  const tz = profile.cityTimezone ?? "Asia/Almaty";
  const now = new Date();
  const today = localDate(now, tz);
  const tomorrow = addDays(today, 1);
  const nowTime = localTime(now, tz);
  const part = dayPart(hourIn(now, tz));
  const firstName = viewer.user.name.split(" ")[0];
  const classLabel = profile.classGrade ? `${profile.classGrade}${profile.classLetter}` : null;
  const schoolName = profile.schoolName ? pickLocalized(profile.schoolName, locale) : null;

  // One schedule read serves both today's lessons and the СОР/СОЧ countdown,
  // and recommendations start in the same wave instead of after it.
  const wideSchedule = getClassSchedule(viewer.user.id, profile.classId, locale, upcomingRange(today));
  const tasksP = getTasks(viewer.user.id, profile.classId, locale);
  const upcomingP = getUpcomingItems(viewer.user.id, profile.classId, locale, today, wideSchedule);
  const [schedule, tasks, calendar, upcomingItems, focus, tm, tf, recs] = await Promise.all([
    profile.classId ? wideSchedule : null,
    tasksP,
    getCalendar(viewer.user.id, profile.schoolId, academicYearStart(now, tz)),
    upcomingP,
    getFocusState(viewer.user.id),
    getTranslations("upcoming"),
    getTranslations("focus"),
    getRecommendations(viewer.user.id, locale, today, upcomingP, tasksP.then((ts) => ts.filter((x) => !x.done && x.dueDate === today).length)),
  ]);
  const plantGrowth = focus.plant ? growthFraction(focus.plant.growthSeconds) : null;
  const lessonsOn = (d: string) => (schedule?.lessons ?? []).filter((l) => l.weekday === weekdayOf(d));
  const todayLessons = lessonsOn(today);
  const tomorrowLessons = lessonsOn(tomorrow);
  const hasSchedule = (schedule?.lessons.length ?? 0) > 0;
  const current = todayLessons.find((l) => nowTime >= hhmm(l.startsAt) && nowTime < hhmm(l.endsAt));
  const next = todayLessons.find((l) => hhmm(l.startsAt) > nowTime);
  // Dated tasks for the week first, then open tasks without a date so they are not forgotten.
  const dueTasks = [
    ...tasks.filter((x) => !x.done && x.dueDate && x.dueDate <= addDays(today, 7)).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)),
    ...tasks.filter((x) => !x.done && !x.dueDate),
  ].slice(0, 5);
  // No lessons today (weekend, holiday): show the next school day right here.
  const nextSchoolDay = hasSchedule && todayLessons.length === 0 ? Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)).find((d) => lessonsOn(d).length > 0) ?? null : null;
  const dateLabel = (d: string) => {
    const n = daysBetween(today, d);
    if (n === 0) return t("relative.today");
    if (n === 1) return t("relative.tomorrow");
    return format.dateTime(new Date(`${d}T12:00:00Z`), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  };

  return (
    <>
      <PageHeader title={t(`greeting.${part}`, { name: firstName })} />

      <div className="-mt-3 mb-5 flex flex-wrap items-center gap-2 text-sm text-muted">
        {schoolName && <span className="font-semibold text-text">{schoolName}</span>}
        {classLabel && <span>· {t("classShort", { label: classLabel })}</span>}
        {profile.classStatus === "unverified" && (
          <Badge tone="warning" title={t("unverifiedHint")}>
            {t("unverified")}
          </Badge>
        )}
      </div>

      <div className="mb-5 animate-fade-up">
        <AcademicWeek calendar={calendar} timeZone={tz} serverNow={now.getTime()} isAdmin={viewer.isAnyAdmin} />
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
        <Card className={cn("animate-fade-up [animation-delay:40ms]", linkCardClass)}>
          <CardHeader
            title={<span className="flex items-center gap-2"><CalendarClock className="size-5 text-accent-ink" aria-hidden />{tm("title")}</span>}
            action={<StretchedLink href="/prepare">{tm("all")}</StretchedLink>}
          />
          {!hasSchedule && upcomingItems.length === 0 ? (
            <p className="text-sm text-muted">{t("assessments.notConnected")}</p>
          ) : (
            <UpcomingAssessments items={upcomingItems} calendar={calendar} timeZone={tz} serverNow={now.getTime()} />
          )}
        </Card>
        <MentorCard items={recs.items} aiAvailable className="animate-fade-up [animation-delay:80ms]" />
      </div>

      {(current || next) && (
        <div className="mb-5 flex animate-fade-up flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-accent-soft px-5 py-4">
          <span className="text-sm font-bold text-accent-ink">{current ? t("nowLesson") : t("nextLesson")}</span>
          <span className="font-bold text-text">{(current ?? next)!.subject}</span>
          <span className="text-sm text-muted">
            {hhmm((current ?? next)!.startsAt)}–{hhmm((current ?? next)!.endsAt)}
            {(current ?? next)!.room ? ` · ${(current ?? next)!.room}` : ""}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
        <Card className={cn("animate-fade-up", linkCardClass)}>
          <CardHeader
            title={t("today.title")}
            action={
              <StretchedLink href="/schedule">{t("openSchedule")}</StretchedLink>
            }
          />
          {!hasSchedule ? (
            <EmptyState
              icon={<CalendarDays className="size-6" aria-hidden />}
              title={t("today.emptyTitle", { label: classLabel ?? "" })}
              description={t("today.emptyDescription")}
              action={<Button asChild><Link href="/schedule?edit=1&import=1"><Upload className="size-4" aria-hidden />{t("today.upload")}</Link></Button>}
            />
          ) : todayLessons.length === 0 ? (
            nextSchoolDay ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted">{t("today.noLessonsNext", { day: dateLabel(nextSchoolDay) })}</p>
                <ul className="flex flex-col gap-2">
                  {lessonsOn(nextSchoolDay).map((l) => (
                    <LessonRow key={l.id} lesson={l} />
                  ))}
                </ul>
              </div>
            ) : (
              <p className="py-3 text-sm text-muted">{t("today.noLessons")}</p>
            )
          ) : (
            <ul className="flex flex-col gap-2">
              {todayLessons.map((l) => (
                <LessonRow key={l.id} lesson={l} state={l === current ? "now" : nowTime >= hhmm(l.endsAt) ? "past" : !current && l === next ? "next" : undefined} />
              ))}
            </ul>
          )}
        </Card>

        <div className="flex flex-col gap-4 md:gap-5">
          <Card className={cn("animate-fade-up [animation-delay:80ms]", linkCardClass)}>
            <CardHeader
              title={t("tasks.title")}
              action={
                <StretchedLink href="/tasks">{t("tasks.all")}</StretchedLink>
              }
            />
            {dueTasks.length === 0 ? (
              <EmptyState icon={<ListChecks className="size-6" aria-hidden />} title={t("tasks.empty")} className="py-4" />
            ) : (
              <ul className="flex flex-col gap-2">
                {dueTasks.map((x) => (
                  <HomeTaskRow key={`${x.kind}-${x.id}`} task={x} dueLabel={x.dueDate ? dateLabel(x.dueDate) : null} overdue={Boolean(x.dueDate && x.dueDate < today)} />
                ))}
              </ul>
            )}
          </Card>
        </div>

        {hasSchedule && nextSchoolDay !== tomorrow && (
          <Card className={cn("animate-fade-up [animation-delay:120ms]", linkCardClass)}>
            <CardHeader title={t("tomorrow.title")} action={<StretchedLink href="/schedule">{t("openSchedule")}</StretchedLink>} />
            {tomorrowLessons.length === 0 ? (
              <p className="text-sm text-muted">{t("today.noLessonsTomorrow")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {tomorrowLessons.map((l) => (
                  <LessonRow key={l.id} lesson={l} />
                ))}
              </ul>
            )}
          </Card>
        )}

        <Card className={cn("animate-fade-up [animation-delay:140ms]", linkCardClass)}>
          <CardHeader
            title={<span className="flex items-center gap-2"><Sprout className="size-5 text-accent-ink" aria-hidden />{t("focus.title")}</span>}
            action={<StretchedLink href="/focus">{t("focus.open")}</StretchedLink>}
          />
          {focus.active ? (
            <p className="text-sm text-text">{t("focus.active")}</p>
          ) : plantGrowth !== null ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">{t("focus.growing", { percent: Math.round(plantGrowth * 100), stage: tf(`stages.${stageOf(plantGrowth)}`) })}</p>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(plantGrowth * 100)}%` }} /></div>
            </div>
          ) : (
            <p className="text-sm text-muted">{t("focus.empty")}</p>
          )}
        </Card>

        <Card className={cn("animate-fade-up [animation-delay:160ms]", linkCardClass)}>
          <CardHeader
            title={t("goals.title")}
            action={
              <StretchedLink href="/profile#goals">{t("goals.edit")}</StretchedLink>
            }
          />
          {profile.goals.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {profile.goals.map((g, i) => (
                <li key={i} className="flex items-start gap-3 rounded-field bg-surface-2 px-4 py-3 text-[15px]">
                  <Target className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />
                  <span className="min-w-0 break-words">{g}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<Target className="size-6" aria-hidden />} title={t("goals.emptyTitle")} description={t("goals.emptyDescription")} />
          )}
        </Card>
      </div>
    </>
  );
}
