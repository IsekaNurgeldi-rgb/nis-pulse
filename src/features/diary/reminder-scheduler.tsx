"use client";
import { BellRing, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { acknowledgeReminder, upcomingReminders } from "./actions";

type Due = { id: string; title: string; description: string | null; at: string; sound: boolean };

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.65);
  } catch {
    /* sound is best effort */
  }
}

async function systemNotify(title: string, body: string | null) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body: body ?? undefined, tag: title, icon: "/icon.svg" });
    else new Notification(title, { body: body ?? undefined });
    return true;
  } catch {
    return false;
  }
}

/**
 * Fires personal reminders while the app is open: system notification when the
 * student allowed it, otherwise an in-app banner. Missed ones show on next open.
 */
export function ReminderScheduler() {
  const t = useTranslations("diary.reminders");
  const [shown, setShown] = useState<(Due & { missed: boolean })[]>([]);
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    let stopped = false;
    const fire = async (r: Due, missed: boolean) => {
      timers.current.delete(r.id);
      if (r.sound && !missed) beep();
      const sys = !missed && (await systemNotify(r.title, r.description));
      if (!sys || missed) setShown((s) => (s.some((x) => x.id === r.id) ? s : [...s, { ...r, missed }]));
      await acknowledgeReminder(r.id).catch(() => undefined);
    };
    const load = async () => {
      const list = await upcomingReminders(6).catch(() => []);
      if (stopped) return;
      const now = Date.now();
      for (const r of list) {
        if (timers.current.has(r.id)) continue;
        const delay = new Date(r.at).getTime() - now;
        if (delay <= 0) void fire(r, delay < -5 * 60_000);
        else timers.current.set(r.id, window.setTimeout(() => void fire(r, false), delay));
      }
    };
    void load();
    const interval = window.setInterval(load, 5 * 60_000);
    const map = timers.current;
    return () => {
      stopped = true;
      window.clearInterval(interval);
      map.forEach((id) => window.clearTimeout(id));
      map.clear();
    };
  }, []);

  if (shown.length === 0) return null;
  return (
    <div className="fixed right-4 bottom-24 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 lg:bottom-6" role="status" aria-live="assertive">
      {shown.map((r) => (
        <div key={r.id} className="flex items-start gap-3 rounded-card border border-border bg-surface p-4 shadow-card">
          <BellRing className="mt-0.5 size-5 shrink-0 text-accent-ink" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-text">{r.title}</p>
            {r.description && <p className="text-sm text-muted">{r.description}</p>}
            {r.missed && <p className="text-xs text-muted">{t("missed")}</p>}
          </div>
          <button type="button" aria-label={t("dismiss")} onClick={() => setShown((s) => s.filter((x) => x.id !== r.id))} className="text-muted hover:text-text"><X className="size-4" aria-hidden /></button>
        </div>
      ))}
    </div>
  );
}
