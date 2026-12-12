import { CalendarDays, ListChecks, Target } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { AssessmentRow, LessonRow } from "@/features/schedule/schedule-items";
import { pickLocalized } from "@/i18n/localized";
import { addDays, daysBetween, hhmm, localDate, localTime, weekdayOf } from "@/lib/dates";
import { dayPart, hourIn } from "@/lib/time";
import { cn } from "@/lib/utils";
import { getClassSchedule } from "@/server/schedule";
import { requireViewer } from "@/server/session";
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

  const [schedule, tasks] = await Promise.all([
    profile.classId ? getClassSchedule(viewer.user.id, profile.classId, locale, { from: today, to: addDays(today, 14) }) : null,
    getTasks(viewer.user.id, profile.classId, locale),
  ]);
  const lessonsOn = (d: string) => (schedule?.lessons ?? []).filter((l) => l.weekday === weekdayOf(d));
  const todayLessons = lessonsOn(today);
  const tomorrowLessons = lessonsOn(tomorrow);
  const hasSchedule = (schedule?.lessons.length ?? 0) > 0;
  const current = todayLessons.find((l) => nowTime >= hhmm(l.startsAt) && nowTime < hhmm(l.endsAt));
  const next = todayLessons.find((l) => hhmm(l.startsAt) > nowTime);
  const upcoming = schedule?.assessments ?? [];
  const dueTasks = tasks.filter((x) => !x.done && x.dueDate && x.dueDate <= addDays(today, 7)).slice(0, 5);
  const dateLabel = (d: string) => {
    const n = daysBetween(today, d);
    if (n === 0) return t("relative.today");
    if (n === 1) return t("relative.tomorrow");
    return format.dateTime(new Date(`${d}T12:00:00Z`), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  };

  return (
    <>
      <PageHeader
        title={t(`greeting.${part}`, { name: firstName })}
        description={<span className="capitalize-first">{format.dateTime(now, { weekday: "long", day: "numeric", month: "long", timeZone: tz })}</span>}
      />

      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted">
        {schoolName && <span className="font-semibold text-text">{schoolName}</span>}
        {classLabel && <span>· {t("classShort", { label: classLabel })}</span>}
        {profile.classStatus === "unverified" && (
          <Badge tone="warning" title={t("unverifiedHint")}>
            {t("unverified")}
          </Badge>
        )}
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
        <Card className="animate-fade-up">
          <CardHeader
            title={t("today.title")}
            action={
              <Link href="/schedule" className="text-sm font-semibold text-accent-ink hover:underline">
                {t("openSchedule")}
              </Link>
            }
          />
          {!hasSchedule ? (
            <EmptyState icon={<CalendarDays className="size-6" aria-hidden />} title={t("today.emptyTitle", { label: classLabel ?? "" })} description={t("today.emptyDescription")} />
          ) : todayLessons.length === 0 ? (
            <p className="py-3 text-sm text-muted">{t("today.noLessons")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {todayLessons.map((l) => (
                <LessonRow key={l.id} lesson={l} state={l === current ? "now" : nowTime >= hhmm(l.endsAt) ? "past" : !current && l === next ? "next" : undefined} />
              ))}
            </ul>
          )}
        </Card>

        <div className="flex flex-col gap-4 md:gap-5">
          <Card className="animate-fade-up [animation-delay:40ms]">
            <CardHeader title={t("assessments.title")} />
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted">{hasSchedule ? t("assessments.none") : t("assessments.notConnected")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {upcoming.slice(0, 4).map((a) => (
                  <AssessmentRow key={a.id} item={a} showDate dateLabel={dateLabel(a.date)} />
                ))}
              </ul>
            )}
          </Card>

          <Card className="animate-fade-up [animation-delay:80ms]">
            <CardHeader
              title={t("tasks.title")}
              action={
                <Link href="/tasks" className="text-sm font-semibold text-accent-ink hover:underline">
                  {t("tasks.all")}
                </Link>
              }
            />
            {dueTasks.length === 0 ? (
              <EmptyState icon={<ListChecks className="size-6" aria-hidden />} title={t("tasks.empty")} className="py-4" />
            ) : (
              <ul className="flex flex-col gap-2">
                {dueTasks.map((x) => (
                  <li key={`${x.kind}-${x.id}`} className="flex items-center justify-between gap-3 rounded-field bg-surface-2 px-4 py-2.5 text-[15px]">
                    <span className="min-w-0 truncate font-semibold text-text">{x.title}</span>
                    <span className={cn("shrink-0 text-sm", x.dueDate! < today ? "font-semibold text-danger" : "text-muted")}>{dateLabel(x.dueDate!)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {hasSchedule && (
          <Card className="animate-fade-up [animation-delay:120ms]">
            <CardHeader title={t("tomorrow.title")} />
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

        <Card className="animate-fade-up [animation-delay:160ms]">
          <CardHeader
            title={t("goals.title")}
            action={
              <Link href="/profile#goals" className="text-sm font-semibold text-accent-ink hover:underline">
                {t("goals.edit")}
              </Link>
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
