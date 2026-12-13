import { BarChart3, TreeDeciduous } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { FocusGarden } from "@/features/focus/focus-garden";
import { GardenTile } from "@/features/focus/garden-tile";
import { addDays, localDate } from "@/lib/dates";
import { getFocusState, getFocusStats, getGarden, getPlanTask } from "@/server/focus";
import { getSubjects } from "@/server/schedule";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("focus") };
}

export default async function FocusPage({ searchParams }: { searchParams: Promise<{ item?: string; subject?: string; topic?: string }> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  const [t, format, locale] = await Promise.all([getTranslations("focus"), getFormatter(), getLocale()]);
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const today = localDate(new Date(), tz);
  const weekStart = addDays(today, -6);
  const uuid = /^[0-9a-f-]{36}$/i;
  const [planTask, state, subjects, garden, stats] = await Promise.all([
    sp.item && uuid.test(sp.item) ? getPlanTask(viewer.user.id, sp.item) : null,
    getFocusState(viewer.user.id),
    getSubjects(viewer.user.id, locale),
    getGarden(viewer.user.id, locale),
    getFocusStats(viewer.user.id, locale, new Date(`${addDays(today, -30)}T00:00:00Z`)),
  ]);
  const minutes = (s: number) => Math.round(s / 60);
  const week = stats.filter((s) => localDate(s.startedAt, tz) >= weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => ({ d, sec: week.filter((s) => localDate(s.startedAt, tz) === d).reduce((a, s) => a + (s.focusedSeconds ?? 0), 0) }));
  const max = Math.max(1, ...days.map((x) => x.sec));
  const bySubject = new Map<string, number>();
  for (const s of stats) bySubject.set(s.subject ?? t("noSubject"), (bySubject.get(s.subject ?? t("noSubject")) ?? 0) + (s.focusedSeconds ?? 0));
  const byMethod = new Map<string, number>();
  for (const s of stats) byMethod.set(s.method, (byMethod.get(s.method) ?? 0) + 1);
  const pomodorosToday = stats.filter((s) => s.method === "pomodoro" && localDate(s.startedAt, tz) === today).length;

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <FocusGarden
        active={state.active ? { planItemId: state.active.planItemId, startedAt: state.active.startedAt.toISOString(), pausedAt: state.active.pausedAt?.toISOString() ?? null, pausedSeconds: state.active.pausedSeconds, plannedSeconds: state.active.plannedSeconds, method: state.active.method, topic: state.active.topic, subjectId: state.active.subjectId } : null}
        plant={state.plant ? { species: state.plant.species, growthSeconds: state.plant.growthSeconds, plantedAt: state.plant.plantedAt.toISOString() } : null}
        subjects={subjects}
        completedPomodorosToday={pomodorosToday}
        planTask={planTask}
        prefill={!planTask && sp.subject && uuid.test(sp.subject) ? { subjectId: sp.subject, topic: (sp.topic ?? "").slice(0, 200) } : null}
      />

      <section className="mt-8 grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col gap-3 lg:col-span-2">
          <h2 className="flex items-center gap-2 font-bold text-text"><BarChart3 className="size-5 text-accent-ink" aria-hidden />{t("stats.title")}</h2>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-field bg-surface-2 p-3"><p className="text-2xl font-extrabold text-text">{week.length}</p><p className="text-xs text-muted">{t("stats.sessions")}</p></div>
            <div className="rounded-field bg-surface-2 p-3"><p className="text-2xl font-extrabold text-text">{minutes(week.reduce((a, s) => a + (s.focusedSeconds ?? 0), 0))}</p><p className="text-xs text-muted">{t("stats.minutes")}</p></div>
            <div className="rounded-field bg-surface-2 p-3"><p className="text-2xl font-extrabold text-text">{garden.length}</p><p className="text-xs text-muted">{t("stats.trees")}</p></div>
          </div>
          <div className="flex h-32 items-end gap-2" role="img" aria-label={t("stats.weekChart")}>
            {days.map((x) => (
              <div key={x.d} className="flex h-full flex-1 flex-col items-center gap-1">
                <div className="flex w-full flex-1 items-end"><div className="w-full rounded-t-md bg-accent" style={{ height: `${Math.max(2, (x.sec / max) * 100)}%`, opacity: x.sec ? 1 : 0.25 }} title={`${minutes(x.sec)} ${t("stats.min")}`} /></div>
                <span className="text-[11px] text-muted">{format.dateTime(new Date(`${x.d}T12:00:00Z`), { weekday: "short", timeZone: "UTC" })}</span>
              </div>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-semibold text-text">{t("stats.bySubject")}</p>
              {bySubject.size === 0 ? <p className="text-sm text-muted">{t("stats.empty")}</p> : (
                <ul className="flex flex-col gap-1 text-sm">{[...bySubject].sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span className="font-semibold tabular-nums">{minutes(v)} {t("stats.min")}</span></li>)}</ul>
              )}
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold text-text">{t("stats.byMethod")}</p>
              {byMethod.size === 0 ? <p className="text-sm text-muted">{t("stats.empty")}</p> : (
                <ul className="flex flex-col gap-1 text-sm">{[...byMethod].map(([k, v]) => <li key={k} className="flex justify-between"><span>{t(`methods.${k as "pomodoro"}.name`)}</span><span className="font-semibold">{v}</span></li>)}</ul>
              )}
            </div>
          </div>
          <p className="text-xs text-muted">{t("stats.note")}</p>
        </Card>
        <Card className="flex flex-col gap-3">
          <h2 className="font-bold text-text">{t("history")}</h2>
          {stats.length === 0 ? <p className="text-sm text-muted">{t("stats.empty")}</p> : (
            <ul className="flex flex-col divide-y divide-border text-sm">
              {stats.slice(0, 12).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0 truncate">{s.subject ?? t("noSubject")}{s.topic ? ` · ${s.topic}` : ""}</span>
                  <span className="shrink-0 text-muted tabular-nums">{format.dateTime(s.startedAt, { day: "numeric", month: "short", timeZone: tz })} · {minutes(s.focusedSeconds ?? 0)} {t("stats.min")}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-text"><TreeDeciduous className="size-5 text-accent-ink" aria-hidden />{t("garden.title")}</h2>
        {garden.length === 0 ? (
          <Card><EmptyState icon={<TreeDeciduous className="size-6" aria-hidden />} title={t("garden.empty")} description={t("garden.emptyDescription")} /></Card>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {garden.map((p) => (
              <li key={p.id} className="overflow-hidden rounded-card border border-border bg-surface">
                <GardenTile species={p.species} />
                <div className="p-3 text-sm">
                  <p className="font-semibold text-text">{t(`species.${p.species}`)}</p>
                  <p className="text-xs text-muted">{p.subject ?? t("noSubject")} · {format.dateTime(p.plantedAt, { day: "numeric", month: "short", year: "numeric", timeZone: tz })}</p>
                  <p className="text-xs text-muted">{t("garden.grownIn", { hours: Math.round((p.growthSeconds / 3600) * 10) / 10 })}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
