"use client";
import { Maximize2, Minimize2, Pause, Play, Square, Sprout, TreeDeciduous, Volume2, VolumeX, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { translateDynamic } from "@/i18n/dynamic";
import { focusedSeconds, growthFraction, METHODS, stageOf, type Method } from "@/lib/focus";
import { cn } from "@/lib/utils";
import { finishFocus, gardenPlant, pauseFocus, startFocus } from "./actions";
import { UnderstandingCheck } from "./understanding-check";
import { playAmbience, playPlantSound, setAmbienceVolume, stopAmbience, type Ambience } from "./ambience";
import type { Species } from "./tree-model";

const GardenScene = dynamic(() => import("./garden-scene").then((m) => m.GardenScene), { ssr: false, loading: () => <div className="size-full animate-pulse rounded-card bg-surface-2" /> });

export type ActiveSession = { planItemId?: string | null; startedAt: string; pausedAt: string | null; pausedSeconds: number; plannedSeconds: number | null; method: Method; topic: string | null; subjectId: string | null };
export type PlantState = { species: Species; growthSeconds: number; plantedAt: string } | null;

const BREAK_KEY = "nis-pulse-focus-break";
const PREFS_KEY = "nis-pulse-focus-prefs";
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export type PlanTask = { id: string; topic: string; minutes: number; format: string; status: string; subjectId: string; backHref: string };

export function FocusGarden({ active, plant, subjects, completedPomodorosToday, planTask = null, prefill = null }: { active: ActiveSession | null; plant: PlantState; subjects: { id: string; name: string }[]; completedPomodorosToday: number; planTask?: PlanTask | null; prefill?: { subjectId: string; topic: string } | null }) {
  const t = useTranslations("focus");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [planting, setPlanting] = useState(false);
  const [prefs, setPrefs] = useState({ method: "pomodoro" as Method, minutes: 25, rest: 5, subjectId: "", topic: "", species: "oak" as Species, ambience: "silence" as Ambience, volume: 0.5, plantSound: true });
  const [playing, setPlaying] = useState(false);
  const [breakEnds, setBreakEnds] = useState<number | null>(null);
  const [minimal, setMinimal] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const finishing = useRef(false);
  const [rateItem, setRateItem] = useState<string | null>(null);
  // A plan task (or a topic from a preparation page) fills in the timer settings.
  const task = planTask && planTask.status === "planned" ? planTask : null;

  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (p) setPrefs((x) => ({ ...x, ...p }));
      const b = Number(localStorage.getItem(BREAK_KEY));
      if (b > Date.now()) setBreakEnds(b);
      if (task) setPrefs((x) => ({ ...x, method: "custom", minutes: task.minutes, subjectId: task.subjectId, topic: task.topic }));
      else if (prefill) setPrefs((x) => ({ ...x, subjectId: prefill.subjectId, topic: prefill.topic }));
    } catch {
      /* ignore */
    }
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      stopAmbience();
    };
    // Mount-only: the task/prefill seed the settings once; later edits belong to the student.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = (patch: Partial<typeof prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...next, topic: "" }));
  };

  // Elapsed time from real timestamps, so reloads and tab switches stay correct.
  const focused = active ? focusedSeconds({ startedAt: new Date(active.startedAt), pausedAt: active.pausedAt ? new Date(active.pausedAt) : null, pausedSeconds: active.pausedSeconds }, new Date(now)) : 0;
  const remaining = active?.plannedSeconds ? Math.max(0, active.plannedSeconds - focused) : null;
  const liveGrowth = plant ? plant.growthSeconds + (active ? Math.min(focused, 3600, active.plannedSeconds ?? Infinity) : 0) : 0;
  const g = plant ? growthFraction(liveGrowth) : 0;
  const grown = plant ? growthFraction(plant.growthSeconds) >= 1 : false;
  const breakLeft = breakEnds ? Math.max(0, Math.round((breakEnds - now) / 1000)) : 0;
  // The clock only ticks while a session runs or a break counts down; an idle
  // garden page no longer re-renders four times a second.
  const ticking = Boolean(active && !active.pausedAt) || breakLeft > 0;
  useEffect(() => {
    if (!ticking) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [ticking]);

  const run = <T,>(fn: () => Promise<T>, after?: (r: T) => void) =>
    start(async () => {
      setError(null);
      try {
        const r = await fn();
        if (r && typeof r === "object" && "ok" in r && !(r as { ok: boolean }).ok) setError(translateDynamic(t, `errors.${(r as unknown as { error: string }).error}`, "errors.generic"));
        else after?.(r);
      } catch {
        setError(t("errors.network"));
      }
      router.refresh();
    });

  const begin = () => {
    const m = METHODS[prefs.method];
    run(() => startFocus({ method: prefs.method, plannedMinutes: prefs.method === "flowtime" ? null : prefs.method === "custom" ? prefs.minutes : m.focus, subjectId: prefs.subjectId || null, topic: prefs.topic, species: prefs.species, planItemId: task?.id ?? null }), () => {
      localStorage.removeItem(BREAK_KEY);
      setBreakEnds(null);
    });
  };

  const end = (saveIt: boolean) => {
    if (finishing.current) return;
    finishing.current = true;
    const method = active?.method ?? prefs.method;
    run(() => finishFocus(saveIt), (r) => {
      if (r.ok && r.planItemId) setRateItem(r.planItemId);
      if (saveIt && method !== "flowtime") {
        const m = METHODS[method];
        const long = method === "pomodoro" && m.cycles && (completedPomodorosToday + 1) % m.cycles === 0;
        const rest = method === "custom" ? prefs.rest : long ? m.longRest! : m.rest;
        if (rest > 0) {
          const until = Date.now() + rest * 60_000;
          localStorage.setItem(BREAK_KEY, String(until));
          setBreakEnds(until);
        }
      }
    });
    window.setTimeout(() => (finishing.current = false), 1500);
  };

  // Planned sessions end on their own when time is up.
  useEffect(() => {
    if (active && remaining === 0 && !active.pausedAt) end(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining === 0, active?.startedAt]);

  const toggleSound = () => {
    if (playing) {
      stopAmbience();
      setPlaying(false);
    } else if (prefs.ambience !== "silence") {
      playAmbience(prefs.ambience, prefs.volume);
      setPlaying(true);
    }
  };

  const toggleFullscreen = async () => {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    else await root.current?.requestFullscreen().catch(() => undefined);
  };

  const methodInfo = METHODS[prefs.method];
  const stage = stageOf(g);

  return (
    <div ref={root} className={cn("flex flex-col gap-4", fullscreen && "h-dvh justify-center bg-bg p-6")}>
      <div className={cn("grid min-w-0 grid-cols-1 gap-4", !minimal && "lg:grid-cols-[1fr_340px]")}>
        <div className="relative flex flex-col items-center overflow-hidden rounded-card border border-border bg-[#F5F8F2] dark:bg-surface">
          <div className={cn("w-full", minimal ? "h-[46dvh]" : "h-[52dvh] min-h-[320px]")}>
            <GardenScene species={plant?.species ?? prefs.species} growth={plant || active ? g : null} planting={planting} onPlanted={() => { setPlanting(false); begin(); }} />
          </div>
          {planting && (
            <button type="button" onClick={() => { setPlanting(false); begin(); }} className="absolute top-3 right-3 rounded-full bg-surface/80 px-3 py-1 text-xs font-semibold text-muted backdrop-blur hover:text-text">{t("skip")}</button>
          )}
          <div className="absolute top-3 left-3 flex gap-1">
            <button type="button" onClick={() => setMinimal((m) => !m)} aria-label={t(minimal ? "showPanel" : "minimal")} className="rounded-full bg-surface/80 p-2 text-muted backdrop-blur hover:text-text">{minimal ? <Maximize2 className="size-4" aria-hidden /> : <Minimize2 className="size-4" aria-hidden />}</button>
            <button type="button" onClick={toggleFullscreen} aria-label={t(fullscreen ? "exitFullscreen" : "fullscreen")} className="rounded-full bg-surface/80 p-2 text-muted backdrop-blur hover:text-text">{fullscreen ? <X className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}</button>
          </div>
          <div className="flex w-full flex-col items-center gap-3 px-5 pb-6">
            {plant && <p className="text-xs font-semibold text-muted">{t(`species.${plant.species}`)} · {t(`stages.${stage}`)} · {Math.round(g * 100)}%</p>}
            <p className="font-mono text-6xl font-extrabold tracking-tight text-text tabular-nums" aria-live="off" role="timer" aria-label={t("timer")}>
              {active ? fmt(remaining ?? focused) : breakEnds && breakLeft > 0 ? fmt(breakLeft) : fmt((prefs.method === "flowtime" ? 0 : (prefs.method === "custom" ? prefs.minutes : methodInfo.focus!)) * 60)}
            </p>
            <p className="text-sm text-muted">
              {active ? (active.pausedAt ? t("paused") : active.plannedSeconds ? t("focusing") : t("flowFocusing")) : breakEnds && breakLeft > 0 ? t("onBreak") : t(`methods.${prefs.method}.name`)}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {active ? (
                <>
                  <Button variant="secondary" disabled={pending} onClick={() => run(() => pauseFocus(!active.pausedAt))}>{active.pausedAt ? <><Play className="size-4" aria-hidden />{t("resume")}</> : <><Pause className="size-4" aria-hidden />{t("pause")}</>}</Button>
                  <Button disabled={pending} onClick={() => end(true)}><Square className="size-4" aria-hidden />{t("finish")}</Button>
                  <Button variant="ghost" disabled={pending} onClick={() => end(false)}>{t("cancel")}</Button>
                </>
              ) : breakEnds && breakLeft > 0 ? (
                <Button onClick={() => { localStorage.removeItem(BREAK_KEY); setBreakEnds(null); }}>{t("skipBreak")}</Button>
              ) : grown ? (
                <Button disabled={pending} onClick={() => run(() => gardenPlant())}><TreeDeciduous className="size-4" aria-hidden />{t("toGarden")}</Button>
              ) : plant ? (
                <Button disabled={pending} onClick={begin}><Play className="size-4" aria-hidden />{t("continue")}</Button>
              ) : (
                <Button disabled={pending || planting} onClick={() => { if (prefs.plantSound) playPlantSound(); setPlanting(true); }}><Sprout className="size-4" aria-hidden />{t("plant")}</Button>
              )}
              <Button variant="ghost" onClick={toggleSound} disabled={prefs.ambience === "silence"} aria-pressed={playing}>{playing ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}{t(`sounds.${prefs.ambience}`)}</Button>
            </div>
            {grown && !active && <p className="text-sm text-accent-ink">{t("grownHint")}</p>}
            {(task || active?.planItemId) && !rateItem && <p className="max-w-md text-center text-sm text-muted">{t("planTask", { topic: task?.topic ?? active?.topic ?? "" })}</p>}
            {rateItem && <UnderstandingCheck itemId={rateItem} backHref={planTask?.backHref ?? "/prepare"} onDone={() => setRateItem(null)} />}
            {error && <Alert>{error}</Alert>}
          </div>
        </div>

        {!minimal && (
          <aside className="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface p-5">
            <p className="font-bold text-text">{active ? t("current") : t("settings")}</p>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t("method")}</span>
              <select value={prefs.method} disabled={Boolean(active)} onChange={(e) => save({ method: e.target.value as Method })} className="h-10 w-full min-w-0 rounded-control border border-border bg-surface px-3">
                {(Object.keys(METHODS) as Method[]).map((m) => <option key={m} value={m}>{t(`methods.${m}.name`)}</option>)}
              </select>
              <span className="text-xs text-muted">{t(`methods.${prefs.method}.description`)}</span>
            </label>
            {prefs.method === "custom" && (
              <div className="grid grid-cols-2 gap-2 text-sm">
                <label className="flex flex-col gap-1"><span className="text-muted">{t("focusMinutes")}</span><input type="number" min={1} max={180} value={prefs.minutes} disabled={Boolean(active)} onChange={(e) => save({ minutes: Math.min(180, Math.max(1, Number(e.target.value) || 1)) })} className="h-10 w-full min-w-0 rounded-control border border-border bg-surface px-3" /></label>
                <label className="flex flex-col gap-1"><span className="text-muted">{t("restMinutes")}</span><input type="number" min={0} max={60} value={prefs.rest} onChange={(e) => save({ rest: Math.min(60, Math.max(0, Number(e.target.value) || 0)) })} className="h-10 w-full min-w-0 rounded-control border border-border bg-surface px-3" /></label>
              </div>
            )}
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t("subject")}</span>
              <select value={active?.subjectId ?? prefs.subjectId} disabled={Boolean(active)} onChange={(e) => save({ subjectId: e.target.value })} className="h-10 w-full min-w-0 rounded-control border border-border bg-surface px-3">
                <option value="">{t("noSubject")}</option>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t("topic")}</span>
              <input value={active ? (active.topic ?? "") : prefs.topic} disabled={Boolean(active)} maxLength={200} onChange={(e) => setPrefs((p) => ({ ...p, topic: e.target.value }))} placeholder={t("topicPlaceholder")} className="h-10 w-full min-w-0 rounded-control border border-border bg-surface px-3" />
            </label>
            {!plant && (
              <fieldset className="flex flex-col gap-1 text-sm">
                <legend className="mb-1 text-muted">{t("speciesLabel")}</legend>
                <div className="flex gap-2">
                  {(["oak", "sakura", "spruce"] as const).map((s) => (
                    <button key={s} type="button" aria-pressed={prefs.species === s} onClick={() => save({ species: s })} className={cn("flex-1 rounded-control border px-2 py-2 text-sm font-semibold", prefs.species === s ? "border-accent bg-accent-soft text-accent-ink" : "border-border text-muted")}>{t(`species.${s}`)}</button>
                  ))}
                </div>
              </fieldset>
            )}
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t("sound")}</span>
              <select value={prefs.ambience} onChange={(e) => { const a = e.target.value as Ambience; save({ ambience: a }); if (playing) { if (a === "silence") { stopAmbience(); setPlaying(false); } else playAmbience(a, prefs.volume); } }} className="h-10 w-full min-w-0 rounded-control border border-border bg-surface px-3">
                {(["silence", "rain", "forest", "fireplace", "library", "white"] as const).map((a) => <option key={a} value={a}>{t(`sounds.${a}`)}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t("volume")}</span>
              <input type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => { const v = Number(e.target.value); save({ volume: v }); setAmbienceVolume(v); }} className="accent-[var(--accent)]" />
            </label>
            <label className="flex items-center gap-2 text-sm text-muted">
              <input type="checkbox" checked={prefs.plantSound} onChange={(e) => save({ plantSound: e.target.checked })} className="accent-[var(--accent)]" />
              {t("plantSound")}
            </label>
            <p className="text-xs text-muted">{t("fairness")}</p>
          </aside>
        )}
      </div>
    </div>
  );
}
