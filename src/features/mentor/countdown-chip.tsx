"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { countdown, TONE_CLASSES, type Countdown } from "@/lib/countdown";
import { cn } from "@/lib/utils";

/** Re-renders on its own: every 15 s close to the start, every minute otherwise. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

type Label = (key: "daysHours" | "days" | "hoursMinutes" | "minutes" | "tomorrow" | "todayNoTime" | "running" | "done", values?: Record<string, number>) => string;

export function countdownLabel(t: Label, c: Countdown) {
  switch (c.format) {
    case "dh":
      return c.hours ? t("daysHours", { days: c.days, hours: c.hours }) : t("days", { days: c.days });
    case "hm":
      return c.hours ? t("hoursMinutes", { hours: c.hours, minutes: c.minutes }) : t("minutes", { minutes: c.minutes });
    case "days":
      return c.days === 1 ? t("tomorrow") : t("days", { days: c.days });
    case "today":
      return t("todayNoTime");
    case "running":
      return t("running");
    default:
      return t("done");
  }
}

export function CountdownChip({ date, startsAt, timeZone, serverNow, className }: { date: string; startsAt: string | null; timeZone: string; serverNow: number; className?: string }) {
  const t = useTranslations("countdown");
  const live = useNow(15_000);
  const c = countdown(new Date(live ?? serverNow), { date, startsAt }, timeZone);
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold tabular-nums", TONE_CLASSES[c.tone].chip, className)} aria-live="off" title={t(`tones.${c.tone}`)}>
      {countdownLabel(t as unknown as Label, c)}
    </span>
  );
}
