"use client";
import { CalendarClock, ChevronRight, History } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/card";
import { schoolWeekOf, type CalendarData } from "@/lib/academic-calendar";
import { countdown, TONE_CLASSES } from "@/lib/countdown";
import { cn } from "@/lib/utils";
import { CountdownChip, useNow } from "./countdown-chip";

export type UpcomingItem = {
  key: string;
  href: string;
  subject: string;
  kind: "sor" | "soch";
  title: string | null;
  date: string;
  startsAt: string | null;
  topics: string[];
  prep: { done: number; total: number } | null;
};

/**
 * "Upcoming assessments": sorted by date, live countdown with soft colours.
 * Finished ones move to the history list (nothing is deleted). Works offline
 * with the saved snapshot too.
 */
export function UpcomingAssessments({ items, calendar, timeZone, serverNow, limit = 4, linkable = true }: { items: UpcomingItem[]; calendar: CalendarData | null; timeZone: string; serverNow: number; limit?: number; linkable?: boolean }) {
  const t = useTranslations("upcoming");
  const format = useFormatter();
  const now = useNow(60_000) ?? serverNow;
  const [showHistory, setShowHistory] = useState(false);
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date) || (a.startsAt ?? "").localeCompare(b.startsAt ?? ""));
  const isDone = (i: UpcomingItem) => countdown(new Date(now), i, timeZone).tone === "done";
  const upcoming = sorted.filter((i) => !isDone(i));
  const history = sorted.filter(isDone).reverse();

  const card = (i: UpcomingItem, past: boolean) => {
    const week = calendar ? schoolWeekOf(calendar, i.date) : null;
    const tone = countdown(new Date(now), i, timeZone).tone;
    const body = (
      <>
        <span className={cn("absolute inset-y-3 left-0 w-1 rounded-full", TONE_CLASSES[tone].bar)} aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={i.kind === "soch" ? "warning" : "neutral"}>{t(`kinds.${i.kind}`)}</Badge>
            <span className={cn("truncate font-bold", past ? "text-muted" : "text-text")}>{i.subject}</span>
          </div>
          <p className="text-xs text-muted" suppressHydrationWarning>
            {format.dateTime(new Date(`${i.date}T12:00:00Z`), { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" })}
            {i.startsAt ? `, ${i.startsAt.slice(0, 5)}` : ` · ${t("noTime")}`}
            {week ? ` · ${t("week", { n: week })}` : ""}
          </p>
          {(i.title || i.topics.length > 0) && <p className="line-clamp-1 text-xs text-muted">{[i.title, ...i.topics].filter(Boolean).slice(0, 4).join(" · ")}</p>}
          {i.prep && i.prep.total > 0 && (
            <div className="mt-1 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={t("prep", { done: i.prep.done, total: i.prep.total })}>
                <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.round((i.prep.done / i.prep.total) * 100)}%` }} />
              </div>
              <span className="text-[11px] font-semibold text-muted tabular-nums">{i.prep.done}/{i.prep.total}</span>
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <CountdownChip date={i.date} startsAt={i.startsAt} timeZone={timeZone} serverNow={serverNow} />
          {linkable && <ChevronRight className="size-4 text-muted" aria-hidden />}
        </div>
      </>
    );
    const cls = "relative flex items-center gap-3 rounded-field bg-surface-2 py-3 pr-3 pl-5 transition-colors";
    return (
      <li key={i.key}>
        {linkable ? <Link href={i.href} className={cn(cls, "hover:bg-accent-soft/50")}>{body}</Link> : <div className={cls}>{body}</div>}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {upcoming.length === 0 ? (
        <div className="flex items-center gap-3 rounded-field bg-surface-2 px-4 py-4 text-sm text-muted">
          <CalendarClock className="size-5 shrink-0 text-accent-ink" aria-hidden />
          {items.length === 0 ? t("none") : t("noneUpcoming")}
        </div>
      ) : (
        <ul className="flex flex-col gap-2">{upcoming.slice(0, limit).map((i) => card(i, false))}</ul>
      )}
      {upcoming.length > limit && <p className="text-xs text-muted">{t("more", { n: upcoming.length - limit })}</p>}
      {history.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowHistory((s) => !s)} aria-expanded={showHistory} className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-text">
            <History className="size-3.5" aria-hidden />
            {showHistory ? t("hideHistory") : t("showHistory", { n: history.length })}
          </button>
          {showHistory && <ul className="mt-2 flex flex-col gap-2 opacity-80">{history.slice(0, 10).map((i) => card(i, true))}</ul>}
        </div>
      )}
    </div>
  );
}
