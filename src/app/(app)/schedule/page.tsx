import { CalendarDays, ChevronLeft, ChevronRight, Check, PencilLine, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AutoSubmitForm } from "@/components/ui/auto-submit-form";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { AssessmentRow, LessonRow } from "@/features/schedule/schedule-items";
import { ScheduleEditor } from "@/features/schedule/schedule-editor";
import { WeekImport } from "@/features/schedule/week-import";
import { and, eq, isNull } from "drizzle-orm";
import { withUser } from "@/db";
import { consents } from "@/db/schema";
import { visionProvider } from "@/server/ai/vision";
import { addDays, localDate, localTime, monthGrid, startOfWeek, weekdayOf, hhmm } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getClassSchedule, getSubjects, type AssessmentView, type LessonView } from "@/server/schedule";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("schedule") };
}

type View = "day" | "week" | "month";
type TypeFilter = "all" | "lessons" | "sor" | "soch";
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; day?: string; subject?: string; type?: string; edit?: string; import?: string }>;
}) {
  const viewer = await requireViewer();
  const [t, format, locale, sp] = await Promise.all([getTranslations("schedule"), getFormatter(), getLocale(), searchParams]);
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const today = localDate(new Date(), tz);
  const view: View = sp.view === "week" || sp.view === "month" ? sp.view : "day";
  const day = sp.day && DAY_RE.test(sp.day) ? sp.day : today;
  const type: TypeFilter = (["lessons", "sor", "soch"] as const).find((x) => x === sp.type) ?? "all";
  const subject = sp.subject ?? "";

  if (sp.edit === "1") {
    const [data, subjects, consent] = await Promise.all([
      getClassSchedule(viewer.user.id, viewer.profile.classId, locale, { from: addDays(today, -7), to: addDays(today, 180) }),
      getSubjects(viewer.user.id, locale),
      withUser(viewer.user.id, (tx) =>
        tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, viewer.user.id), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt))),
      ),
    ]);
    return (
      <>
        <PageHeader
          title={t("edit.title")}
          description={t("edit.description")}
          action={
            <Link href="/schedule?view=week" className="inline-flex h-10 items-center gap-1.5 rounded-control bg-accent px-4 text-sm font-semibold text-on-accent">
              <Check className="size-4" aria-hidden />
              {t("edit.done")}
            </Link>
          }
        />
        <div className="mb-8 flex flex-col">
          <WeekImport
            subjects={subjects}
            weekdayNames={t("weekdaysLong").split(",")}
            hasLessons={data.lessons.length > 0}
            aiReady={visionProvider() !== null}
            aiConsent={consent.length > 0}
            defaultOpen={data.lessons.length === 0 || sp.import === "1"}
          />
        </div>
        <ScheduleEditor
          lessons={data.lessons}
          classLessons={data.classLessons}
          hiddenSlots={data.hiddenSlots}
          assessments={data.assessments}
          hiddenAssessments={data.hiddenAssessments}
          subjects={subjects}
          weekdayNames={t("weekdaysLong").split(",")}
          today={today}
        />
      </>
    );
  }
  const grid = view === "month" ? monthGrid(day) : null;
  const from = view === "day" ? day : view === "week" ? startOfWeek(day) : grid![0];
  const to = view === "day" ? day : view === "week" ? addDays(startOfWeek(day), 6) : grid![grid!.length - 1];
  const data = await getClassSchedule(viewer.user.id, viewer.profile.classId, locale, { from, to });

  const subjectsInUse = [...new Map([...data.lessons, ...data.assessments].map((x) => [x.subjectId, x.subject])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], locale),
  );
  const lessonsShown = type === "all" || type === "lessons" ? data.lessons.filter((l) => !subject || l.subjectId === subject) : [];
  const assessmentsShown = data.assessments.filter(
    (a) => (type === "all" || type === a.kind) && (!subject || a.subjectId === subject),
  );
  const noScheduleAtAll = data.lessons.length === 0 && data.assessments.length === 0;

  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ view, day, ...(subject ? { subject } : {}), ...(type !== "all" ? { type } : {}), ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/schedule?${p}`;
  };
  const step = view === "day" ? 1 : view === "week" ? 7 : 31;
  const shift = (n: number) => (view === "month" ? `${addDays(`${day.slice(0, 7)}-15`, n > 0 ? 31 : -31).slice(0, 7)}-01` : addDays(day, n * step));
  const dayLabel = (d: string, opts: { weekday?: "long" | "short"; day?: "numeric"; month?: "long" | "short"; year?: "numeric" } = { weekday: "long", day: "numeric", month: "long" }) =>
    format.dateTime(new Date(`${d}T12:00:00Z`), { ...opts, timeZone: "UTC" });

  const nowTime = localTime(new Date(), tz);
  const lessonState = (l: LessonView, d: string): "now" | "next" | "past" | undefined => {
    if (d !== today) return undefined;
    const s = hhmm(l.startsAt);
    const e = hhmm(l.endsAt);
    if (nowTime >= s && nowTime < e) return "now";
    if (nowTime >= e) return "past";
    return undefined;
  };

  function renderDay(d: string, compact?: boolean) {
    const ls = lessonsShown.filter((l) => l.weekday === weekdayOf(d));
    const as = assessmentsShown.filter((a) => a.date === d);
    const nextIdx = d === today ? ls.findIndex((l) => hhmm(l.startsAt) > nowTime) : -1;
    const hasNow = ls.some((l) => lessonState(l, d) === "now");
    return (
      <section className={cn(compact && "rounded-card border border-border bg-surface p-4 shadow-card")}>
        {compact && (
          <h2 className={cn("mb-3 text-sm font-bold capitalize-first", d === today ? "text-accent-ink" : "text-text")}>
            {dayLabel(d, { weekday: "long", day: "numeric", month: "short" })}
          </h2>
        )}
        {as.length > 0 && <ul className="mb-3 flex flex-col gap-2">{as.map((a) => <AssessmentRow key={a.id} item={a} />)}</ul>}
        {ls.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {ls.map((l, i) => (
              <LessonRow key={l.id} lesson={l} state={lessonState(l, d) ?? (!hasNow && i === nextIdx ? "next" : undefined)} />
            ))}
          </ul>
        ) : as.length === 0 ? (
          <p className="py-2 text-sm text-muted">{t("noLessonsDay")}</p>
        ) : null}
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        description={
          data.lastSyncedAt
            ? t("lastSync", { time: format.dateTime(data.lastSyncedAt, { dateStyle: "medium", timeStyle: "short", timeZone: tz }) })
            : t("description")
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/schedule?edit=1&import=1" className="inline-flex h-10 items-center gap-1.5 rounded-control bg-accent px-4 text-sm font-semibold text-on-accent">
              <Sparkles className="size-4" aria-hidden />
              {t("import.short")}
            </Link>
            <Link href="/schedule?edit=1" className="inline-flex h-10 items-center gap-1.5 rounded-control border border-border bg-surface px-4 text-sm font-semibold text-text hover:border-border-strong">
              <PencilLine className="size-4" aria-hidden />
              {t("edit.open")}
            </Link>
          </div>
        }
      />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex self-start rounded-control border border-border bg-surface p-1" role="tablist">
          {(
            [
              ["day", today, t("views.today")],
              ["day", addDays(today, 1), t("views.tomorrow")],
              ["week", day, t("views.week")],
              ["month", day, t("views.month")],
            ] as const
          ).map(([v, d, label], i) => {
            const active = v === view && (v !== "day" || d === day);
            return (
              <Link
                key={i}
                href={href({ view: v, day: d })}
                role="tab"
                aria-selected={active}
                className={cn("rounded-[10px] px-3 py-1.5 text-sm font-semibold", active ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-text")}
              >
                {label}
              </Link>
            );
          })}
        </div>
        <AutoSubmitForm className="flex flex-wrap gap-2" action="/schedule">
          <input type="hidden" name="view" value={view} />
          <input type="hidden" name="day" value={day} />
          <select name="subject" defaultValue={subject} aria-label={t("filters.subject")} className="h-10 rounded-control border border-border bg-surface px-3 text-sm">
            <option value="">{t("filters.allSubjects")}</option>
            {subjectsInUse.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <select name="type" defaultValue={type} aria-label={t("filters.type")} className="h-10 rounded-control border border-border bg-surface px-3 text-sm">
            {(["all", "lessons", "sor", "soch"] as const).map((x) => (
              <option key={x} value={x}>
                {t(`filters.types.${x}`)}
              </option>
            ))}
          </select>
          <button type="submit" className="sr-only">
            {t("filters.apply")}
          </button>
        </AutoSubmitForm>
      </div>

      {noScheduleAtAll && view !== "month" ? (
        <Card>
          <EmptyState
            icon={<CalendarDays className="size-6" aria-hidden />}
            title={t("emptyTitle")}
            description={t("emptyDescription")}
            action={
              <Link href="/schedule?edit=1&import=1" className="inline-flex h-11 items-center gap-1.5 rounded-control bg-accent px-5 text-sm font-semibold text-on-accent">
                <Sparkles className="size-4" aria-hidden />
                {t("import.open")}
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-4 flex items-center justify-between gap-3">
            <Link href={href({ day: shift(-1) })} className="rounded-control p-2 text-muted hover:bg-surface hover:text-text" aria-label={t("prev")}>
              <ChevronLeft className="size-5" />
            </Link>
            <p className="text-center font-bold text-text capitalize-first">
              {view === "day"
                ? dayLabel(day)
                : view === "week"
                  ? `${dayLabel(from, { day: "numeric", month: "short" })} – ${dayLabel(to, { day: "numeric", month: "short" })}`
                  : dayLabel(`${day.slice(0, 7)}-15`, { month: "long", year: "numeric" })}
            </p>
            <Link href={href({ day: shift(1) })} className="rounded-control p-2 text-muted hover:bg-surface hover:text-text" aria-label={t("nextPeriod")}>
              <ChevronRight className="size-5" />
            </Link>
          </div>

          {view === "day" && (
            <Card>
              {renderDay(day)}
            </Card>
          )}

          {view === "week" && (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 7 }, (_, i) => addDays(from, i))
                .filter((d) => weekdayOf(d) <= 5 || lessonsShown.some((l) => l.weekday === weekdayOf(d)) || assessmentsShown.some((a) => a.date === d))
                .map((d) => (
                  <div key={d}>{renderDay(d, true)}</div>
                ))}
            </div>
          )}

          {view === "month" && grid && (
            <MonthGrid grid={grid} month={day.slice(0, 7)} today={today} items={assessmentsShown} weekdayNames={t("weekdaysShort").split(",")} hrefFor={(d) => href({ view: "day", day: d })} kindLabel={(k) => t(`kinds.${k}`)} />
          )}

          {view === "month" && assessmentsShown.length > 0 && (
            <Card className="mt-4">
              <ul className="flex flex-col gap-2">
                {assessmentsShown.map((a) => (
                  <AssessmentRow key={a.id} item={a} showDate dateLabel={dayLabel(a.date, { day: "numeric", month: "long" })} />
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </>
  );
}

function MonthGrid({
  grid,
  month,
  today,
  items,
  weekdayNames,
  hrefFor,
  kindLabel,
}: {
  grid: string[];
  month: string;
  today: string;
  items: AssessmentView[];
  weekdayNames: string[];
  hrefFor: (d: string) => string;
  kindLabel: (k: "sor" | "soch") => string;
}) {
  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface shadow-card">
      <div className="grid grid-cols-7 border-b border-border text-center text-xs font-bold text-muted">
        {weekdayNames.map((w) => (
          <div key={w} className="py-2">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {grid.map((d) => {
          const dayItems = items.filter((a) => a.date === d);
          return (
            <Link
              key={d}
              href={hrefFor(d)}
              className={cn(
                "flex min-h-16 flex-col gap-1 border-r border-b border-border p-1.5 text-sm hover:bg-surface-2 sm:min-h-20",
                !d.startsWith(month) && "text-muted/50",
              )}
            >
              <span className={cn("flex size-6 items-center justify-center rounded-full text-xs font-bold", d === today && "bg-accent text-on-accent")}>
                {Number(d.slice(8))}
              </span>
              {dayItems.slice(0, 2).map((a) => (
                <span
                  key={a.id}
                  className={cn(
                    "truncate rounded px-1 text-[10px] font-bold sm:text-[11px]",
                    a.kind === "soch" ? "bg-warning-soft text-warning" : "bg-accent-soft text-accent-ink",
                  )}
                >
                  {kindLabel(a.kind)} {a.subject}
                </span>
              ))}
              {dayItems.length > 2 && <span className="text-[10px] text-muted">+{dayItems.length - 2}</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
