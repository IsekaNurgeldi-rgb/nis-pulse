"use client";
import { CalendarDays, Info, TreePalm } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { academicStatus, type CalendarData } from "@/lib/academic-calendar";
import { localDate } from "@/lib/dates";
import { useNow } from "@/features/mentor/countdown-chip";

/**
 * Date, school week, quarter and holidays. Recomputed every minute, so the
 * week and quarter switch on their own at midnight (Asia/Almaty by default).
 */
export function AcademicWeek({ calendar, timeZone, serverNow, isAdmin }: { calendar: CalendarData | null; timeZone: string; serverNow: number; isAdmin?: boolean }) {
  const t = useTranslations("academic");
  const format = useFormatter();
  const now = new Date(useNow(60_000) ?? serverNow);
  const today = localDate(now, timeZone);
  const s = academicStatus(calendar, today);
  const day = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  return (
    <section aria-label={t("label")} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5 shadow-card sm:flex-row sm:items-center sm:gap-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
          {s.state === "holiday" || s.state === "summer" ? <TreePalm className="size-5" aria-hidden /> : <CalendarDays className="size-5" aria-hidden />}
        </span>
        <div>
          {/* Dates come from the server: some browsers lack Kazakh date data, keep the server text. */}
          <p className="text-[15px] font-bold text-text capitalize-first" suppressHydrationWarning>{format.dateTime(now, { weekday: "long", day: "numeric", month: "long", timeZone })}</p>
          {s.state === "school_day" || s.state === "weekend" || s.state === "day_off" ? (
            <p className="text-sm text-muted">{t("weekQuarter", { week: s.yearWeek, quarter: s.quarter, qweek: s.quarterWeek })}</p>
          ) : s.state === "unconfigured" ? (
            <p className="text-sm text-muted">{t("unconfigured")}</p>
          ) : (
            <p className="text-sm font-semibold text-accent-ink">{s.state === "summer" ? t("summer") : s.state === "before_year" ? t("beforeYear") : "title" in s && s.title ? t("holidayNamed", { title: s.title }) : t("holiday")}</p>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-wrap gap-2 text-xs sm:justify-end">
        {(s.state === "school_day" || s.state === "weekend" || s.state === "day_off") && (
          <>
            {s.state !== "school_day" && s.nextSchoolDay && <Chip><span suppressHydrationWarning>{s.state === "day_off" && s.dayOffTitle ? `${s.dayOffTitle}. ` : ""}{t("nextSchoolDay", { day: day(s.nextSchoolDay) })}</span></Chip>}
            <Chip>{t("weeksLeft", { n: s.weeksLeftInQuarter })}</Chip>
            <Chip>{t("daysLeft", { n: s.schoolDaysLeft })}</Chip>
            {s.nextHoliday && <Chip>{t("nextHoliday", { title: s.nextHoliday.title ?? t("holidays"), n: s.nextHoliday.inDays })}</Chip>}
          </>
        )}
        {(s.state === "holiday" || s.state === "before_year" || s.state === "summer") && s.daysUntilNextQuarter !== null && (
          <Chip>{s.nextQuarter ? t("untilQuarter", { n: s.daysUntilNextQuarter, quarter: s.nextQuarter.quarter }) : t("untilSchool", { n: s.daysUntilNextQuarter })}</Chip>
        )}
        {s.state !== "unconfigured" && s.unconfirmed && (
          <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 font-semibold text-warning" title={t("unconfirmedHint")}><Info className="size-3.5" aria-hidden />{t("unconfirmed")}</span>
        )}
        {s.state !== "unconfigured" && s.unconfirmed && <p className="w-full text-xs text-muted">{t("unconfirmedHint")}</p>}
        {s.state === "unconfigured" && isAdmin && <a href="/admin/calendar" className="rounded-full bg-accent-soft px-2.5 py-1 font-semibold text-accent-ink">{t("configure")}</a>}
      </div>
    </section>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-surface-2 px-2.5 py-1 font-semibold text-muted">{children}</span>;
}
