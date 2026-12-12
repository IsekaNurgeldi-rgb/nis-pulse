"use client";
import { BookOpenCheck, CalendarDays, CloudOff, ListChecks, RefreshCw, Route } from "lucide-react";
import { NextIntlClientProvider, useFormatter, useTranslations, type AbstractIntlMessages } from "next-intl";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { AcademicWeek } from "@/features/calendar/academic-week";
import { useNow } from "@/features/mentor/countdown-chip";
import { UpcomingAssessments } from "@/features/mentor/upcoming-assessments";
import { addDays, localDate, startOfWeek, weekdayOf } from "@/lib/dates";
import { getCurrentSnapshot, PENDING_SIGNOUT_KEY, type StoredSnapshot } from "@/lib/offline/store";
import { cn } from "@/lib/utils";

type Messages = Record<"ru" | "kk" | "en", AbstractIntlMessages>;

export function OfflineApp({ messages }: { messages: Messages }) {
  const [state, setState] = useState<{ loaded: boolean; snap: StoredSnapshot | null }>({ loaded: false, snap: null });
  useEffect(() => {
    // After an offline sign-out nothing personal is shown.
    if (localStorage.getItem(PENDING_SIGNOUT_KEY)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ loaded: true, snap: null });
      return;
    }
    getCurrentSnapshot().then((snap) => setState({ loaded: true, snap }), () => setState({ loaded: true, snap: null }));
    // Back online: load the real page at this address.
    const onOnline = () => window.location.reload();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);
  const nav = typeof navigator !== "undefined" ? navigator.language.slice(0, 2) : "ru";
  const locale = (state.snap?.data.locale ?? (nav === "kk" || nav === "en" ? nav : "ru")) as keyof Messages;
  const timeZone = state.snap?.data.timeZone ?? "Asia/Almaty";
  return (
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone={timeZone}>
      <div className="mx-auto min-h-dvh w-full max-w-3xl px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-10">
        <header className="mb-5 flex items-center justify-between">
          <Logo />
          <button type="button" onClick={() => window.location.reload()} className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-semibold text-muted shadow-card hover:text-text">
            <RefreshCw className="size-3.5" aria-hidden />
            <RetryLabel />
          </button>
        </header>
        {state.loaded && <OfflineContent snap={state.snap} />}
      </div>
    </NextIntlClientProvider>
  );
}

function RetryLabel() {
  return <>{useTranslations("offline")("retry")}</>;
}

function OfflineContent({ snap }: { snap: StoredSnapshot | null }) {
  const t = useTranslations("offline");
  const tm = useTranslations("mentor");
  const format = useFormatter();
  const [week, setWeek] = useState<0 | 1>(0);
  const now = useNow();
  if (now === null) return null;
  if (!snap) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-card border border-border bg-surface p-8 text-center">
        <CloudOff className="size-8 text-muted" aria-hidden />
        <p className="font-bold text-text">{t("noDataTitle")}</p>
        <p className="max-w-sm text-sm text-muted">{t("noDataDescription")}</p>
      </div>
    );
  }
  const d = snap.data;
  const today = localDate(new Date(now), d.timeZone);
  const monday = addDays(startOfWeek(today), week * 7);
  const days = Array.from({ length: 6 }, (_, i) => addDays(monday, i));
  const day = (x: string) => format.dateTime(new Date(`${x}T12:00:00Z`), { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
  const planItems = d.plans.flatMap((p) => p.items.filter((i) => i.day >= today && i.status === "planned").map((i) => ({ ...i, subject: p.subject })));

  return (
    <div className="flex flex-col gap-4">
      <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-field bg-warning-soft px-4 py-3 text-sm text-warning">
        <span className="font-semibold">{t("banner")}</span>
        <span>{t("lastSync", { date: format.dateTime(new Date(snap.syncedAt), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: d.timeZone }) })}</span>
      </div>

      <AcademicWeek calendar={d.calendar} timeZone={d.timeZone} serverNow={now} />

      <section className="rounded-card border border-border bg-surface p-5 shadow-card">
        <h2 className="mb-3 flex items-center gap-2 font-bold text-text"><BookOpenCheck className="size-5 text-accent-ink" aria-hidden />{t("assessments")}</h2>
        <UpcomingAssessments items={d.upcoming} calendar={d.calendar} timeZone={d.timeZone} serverNow={now} limit={20} linkable={false} />
      </section>

      <section className="rounded-card border border-border bg-surface p-5 shadow-card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-bold text-text"><CalendarDays className="size-5 text-accent-ink" aria-hidden />{t("schedule")}{d.classLabel ? ` · ${d.classLabel}` : ""}</h2>
          <div className="flex gap-1 rounded-full bg-surface-2 p-1 text-xs font-semibold">
            {([0, 1] as const).map((w) => (
              <button key={w} type="button" aria-pressed={week === w} onClick={() => setWeek(w)} className={cn("rounded-full px-3 py-1", week === w ? "bg-surface text-text shadow-card" : "text-muted")}>{w === 0 ? t("thisWeek") : t("nextWeek")}</button>
            ))}
          </div>
        </div>
        {d.lessons.length === 0 && d.upcoming.length === 0 ? (
          <p className="text-sm text-muted">{t("noSchedule")}</p>
        ) : (
          <div className="flex flex-col gap-4">
            {days.map((x) => {
              const lessons = d.lessons.filter((l) => l.weekday === weekdayOf(x)).sort((a, b) => a.period - b.period);
              const exams = d.upcoming.filter((u) => u.date === x);
              if (!lessons.length && !exams.length) return null;
              return (
                <div key={x}>
                  <p className={cn("mb-1.5 text-xs font-bold tracking-wide uppercase", x === today ? "text-accent-ink" : "text-muted")}>{day(x)}</p>
                  <ul className="flex flex-col gap-1">
                    {exams.map((e) => <li key={e.key} className="rounded-control bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">{tm(`kinds.${e.kind}`)} · {e.subject}{e.startsAt ? ` · ${e.startsAt.slice(0, 5)}` : ""}</li>)}
                    {lessons.map((l) => (
                      <li key={l.id} className="flex items-center gap-3 rounded-control bg-surface-2 px-3 py-2 text-sm">
                        <span className="w-24 shrink-0 text-muted tabular-nums">{l.startsAt.slice(0, 5)}–{l.endsAt.slice(0, 5)}</span>
                        <span className="min-w-0 flex-1 truncate font-semibold text-text">{l.subject}</span>
                        {l.room && <span className="text-xs text-muted">{l.room}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {planItems.length > 0 && (
        <section className="rounded-card border border-border bg-surface p-5 shadow-card">
          <h2 className="mb-3 flex items-center gap-2 font-bold text-text"><Route className="size-5 text-accent-ink" aria-hidden />{t("plans")}</h2>
          <ul className="flex flex-col gap-1.5">
            {planItems.slice(0, 20).map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2 rounded-control bg-surface-2 px-3 py-2 text-sm">
                <span className="text-xs font-semibold text-muted">{i.day === today ? t("today") : day(i.day)}</span>
                <span className="font-semibold text-text">{i.subject}: {i.topic}</span>
                <span className="text-xs text-muted">{tm(`formats.${i.format as "learn"}.name`)} · {i.minutes} {t("min")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-card border border-border bg-surface p-5 shadow-card">
        <h2 className="mb-3 flex items-center gap-2 font-bold text-text"><ListChecks className="size-5 text-accent-ink" aria-hidden />{t("tasks")}</h2>
        {d.tasks.length === 0 ? <p className="text-sm text-muted">{t("noTasks")}</p> : (
          <ul className="flex flex-col gap-1.5">
            {d.tasks.slice(0, 30).map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 rounded-control bg-surface-2 px-3 py-2 text-sm">
                <span className="min-w-0 truncate font-semibold text-text">{x.title}{x.subject ? <span className="font-normal text-muted"> · {x.subject}</span> : null}</span>
                {x.dueDate && <span className="shrink-0 text-xs text-muted">{day(x.dueDate)}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-center text-xs text-muted">{t("aiOffline")}</p>
    </div>
  );
}
