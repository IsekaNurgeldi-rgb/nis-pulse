"use client";
import { Check, CircleSlash, Loader2, Play, RefreshCw, Sprout, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/card";
import { translateDynamic } from "@/i18n/dynamic";
import { addDays } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { createPlan, moveItem, setItemStatus } from "./actions";

export type PlanItem = { id: string; day: string; topic: string; format: "learn" | "review" | "recall" | "practice" | "test" | "rest"; priority: "low" | "normal" | "high"; minutes: number; status: "planned" | "done" | "skipped" | "declined"; focusSeconds: number; understanding: number | null };

function useRun() {
  const router = useRouter();
  const t = useTranslations("mentor");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn().catch(() => ({ ok: false, error: "network" }));
      if (!r.ok) setError(translateDynamic(t, `errors.${r.error}`, "errors.generic"));
      else after?.();
      router.refresh();
    });
  return { pending, error, run };
}

/** "Start preparing": today's first planned item opens Focus Garden; without a plan one is made first. */
export function StartPrepButton({ assessmentId, nextItemId, canPlan }: { assessmentId: string; nextItemId: string | null; canPlan: boolean }) {
  const t = useTranslations("mentor");
  const router = useRouter();
  const { pending, error, run } = useRun();
  if (nextItemId) return <Button asChild><Link href={`/focus?item=${nextItemId}`}><Play className="size-4" aria-hidden />{t("start")}</Link></Button>;
  return (
    <div className="flex flex-col gap-2">
      <Button disabled={!canPlan || pending} onClick={() => run(() => createPlan(assessmentId), () => router.push(`#plan`))}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}{t("start")}
      </Button>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

export function PlanView({ assessmentId, items, today, assessmentDate, defaultMinutes, hasTopics, moved }: { assessmentId: string; items: PlanItem[]; today: string; assessmentDate: string; defaultMinutes: number; hasTopics: boolean; moved: boolean }) {
  const t = useTranslations("mentor");
  const format = useFormatter();
  const { pending, error, run } = useRun();
  const [minutes, setMinutes] = useState(defaultMinutes);
  const days = [...new Set(items.map((i) => i.day))].sort();
  const dayLabel = (d: string) => (d === today ? t("today") : format.dateTime(new Date(`${d}T12:00:00Z`), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }));
  const moveOptions: string[] = [];
  for (let d = today; d <= assessmentDate && moveOptions.length < 30; d = addDays(d, 1)) moveOptions.push(d);
  const past = assessmentDate < today;

  const controls = (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => createPlan(assessmentId, minutes)); }}>
      <label className="flex flex-col gap-1 text-xs text-muted">
        {t("minutesPerDay")}
        <input type="number" min={10} max={240} step={5} value={minutes} onChange={(e) => setMinutes(Math.min(240, Math.max(10, Number(e.target.value) || 10)))} className="h-9 w-24 rounded-control border border-border bg-surface px-3 text-sm text-text" />
      </label>
      <Button type="submit" size="sm" variant={items.length ? "secondary" : "primary"} disabled={pending || past || !hasTopics}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
        {items.length ? t("replan") : t("makePlan")}
      </Button>
    </form>
  );

  return (
    <div className="flex flex-col gap-4">
      {moved && <Alert tone="accent">{t("moved")}</Alert>}
      {!hasTopics && items.length === 0 ? <p className="text-sm text-muted">{t("needTopics")}</p> : items.length === 0 ? <p className="text-sm text-muted">{t("noPlan")}</p> : null}
      {days.map((d) => (
        <div key={d}>
          <p className={cn("mb-2 text-xs font-bold tracking-wide uppercase", d === today ? "text-accent-ink" : "text-muted")}>{dayLabel(d)}</p>
          <ul className="flex flex-col gap-2">
            {items.filter((i) => i.day === d).map((i) => {
              const inactive = i.status !== "planned";
              return (
                <li key={i.id} className={cn("rounded-field border border-border p-3", inactive && "bg-surface-2")}>
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-sm font-semibold text-text", i.status === "done" && "line-through decoration-accent", (i.status === "skipped" || i.status === "declined") && "text-muted")}>
                        {t(`formats.${i.format}.name`)}: {i.topic}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">{t(`formats.${i.format}.goal`)}</p>
                      <p className="mt-0.5 text-xs text-muted">{t("doneWhen", { criterion: t(`formats.${i.format}.done`) })}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Badge>{t("min", { n: i.minutes })}</Badge>
                      {i.priority === "high" && <Badge tone="warning">{t("priority.high")}</Badge>}
                      {i.priority === "low" && <Badge>{t("priority.low")}</Badge>}
                      {i.status !== "planned" && <Badge tone={i.status === "done" ? "accent" : "neutral"}>{t(`status.${i.status}`)}</Badge>}
                    </div>
                  </div>
                  {(i.focusSeconds > 0 || i.understanding) && (
                    <p className="mt-1 text-xs text-muted">{[i.focusSeconds > 0 ? t("focused", { n: Math.round(i.focusSeconds / 60) }) : null, i.understanding ? t("understood", { n: i.understanding }) : null].filter(Boolean).join(" · ")}</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {i.status === "planned" ? (
                      <>
                        {i.format !== "rest" && <Button asChild size="sm"><Link href={`/focus?item=${i.id}`}><Sprout className="size-4" aria-hidden />{t("focus")}</Link></Button>}
                        <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => setItemStatus(i.id, "done"))}><Check className="size-4" aria-hidden />{t("markDone")}</Button>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setItemStatus(i.id, "skipped"))}><CircleSlash className="size-4" aria-hidden />{t("skip")}</Button>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setItemStatus(i.id, "declined"))}><X className="size-4" aria-hidden />{t("decline")}</Button>
                        <select aria-label={t("moveTo")} value="" disabled={pending} onChange={(e) => e.target.value && run(() => moveItem(i.id, e.target.value))} className="h-9 rounded-control border border-border bg-surface px-2 text-xs text-muted">
                          <option value="">{t("moveTo")}</option>
                          {moveOptions.filter((o) => o !== i.day).map((o) => <option key={o} value={o}>{dayLabel(o)}</option>)}
                        </select>
                      </>
                    ) : (
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setItemStatus(i.id, "planned"))}><Undo2 className="size-4" aria-hidden />{t("undo")}</Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {!past && controls}
      {items.length > 0 && <p className="text-xs text-muted">{t("planNote")}</p>}
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
