"use client";
import { CalendarPlus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { addPeriod, addPublicHolidays, deletePeriod, saveCalendar } from "./actions";

type Period = { id: string; kind: "quarter" | "holiday" | "day_off" | "workday"; quarter: number | null; startsOn: string; endsOn: string; title: string | null };

export function CalendarSettingsForm({ schoolId, academicYear, calendar }: { schoolId: string | null; academicYear: number; calendar: { status: "unconfirmed" | "confirmed"; source: string | null; schoolDaysPerWeek: number } | null }) {
  const t = useTranslations("calendarAdmin");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setError(null);
        setSaved(false);
        start(async () => {
          const r = await saveCalendar({ schoolId, academicYear, status: f.get("status") === "confirmed" ? "confirmed" : "unconfirmed", source: String(f.get("source") ?? ""), schoolDaysPerWeek: f.get("days") === "6" ? 6 : 5 }).catch(() => ({ ok: false as const, error: "network" }));
          if (!r.ok) return setError(translateDynamic(t, `errors.${r.error}`, "errors.generic"));
          setSaved(true);
          router.refresh();
        });
      }}
    >
      <Field label={t("status")}>{(p) => <Select {...p} name="status" defaultValue={calendar?.status ?? "unconfirmed"}><option value="unconfirmed">{t("statuses.unconfirmed")}</option><option value="confirmed">{t("statuses.confirmed")}</option></Select>}</Field>
      <Field label={t("days")}>{(p) => <Select {...p} name="days" defaultValue={String(calendar?.schoolDaysPerWeek ?? 5)}><option value="5">{t("days5")}</option><option value="6">{t("days6")}</option></Select>}</Field>
      <Field label={t("source")} hint={t("sourceHint")}>{(p) => <Input {...p} name="source" maxLength={500} defaultValue={calendar?.source ?? ""} placeholder="https://…" />}</Field>
      <div className="flex items-center gap-3 sm:col-span-3">
        <Button type="submit" loading={pending}>{calendar ? t("save") : t("create")}</Button>
        {saved && <span className="text-sm text-accent-ink">{t("saved")}</span>}
      </div>
      {error && <Alert className="sm:col-span-3">{error}</Alert>}
    </form>
  );
}

export function PeriodEditor({ calendarId, periods }: { calendarId: string; periods: Period[] }) {
  const t = useTranslations("calendarAdmin");
  const router = useRouter();
  const [kind, setKind] = useState<Period["kind"]>("quarter");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn().catch(() => ({ ok: false, error: "network" }));
      if (!r.ok) setError(translateDynamic(t, `errors.${r.error}`, "errors.generic"));
      router.refresh();
    });
  return (
    <div className="flex flex-col gap-4">
      {periods.length === 0 ? (
        <p className="text-sm text-muted">{t("noPeriods")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {periods.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              <Badge tone={p.kind === "quarter" ? "accent" : p.kind === "workday" ? "neutral" : "warning"}>{p.kind === "quarter" ? t("quarterN", { n: p.quarter ?? 0 }) : t(`kinds.${p.kind}`)}</Badge>
              <span className="font-semibold tabular-nums text-text">{p.startsOn}{p.endsOn !== p.startsOn ? ` — ${p.endsOn}` : ""}</span>
              {p.title && <span className="text-muted">{p.title}</span>}
              <button type="button" aria-label={t("delete")} disabled={pending} onClick={() => run(() => deletePeriod(p.id))} className="ml-auto rounded-control p-1.5 text-muted hover:text-danger"><Trash2 className="size-4" aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid gap-3 rounded-field border border-border p-4 sm:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const g = (k: string) => String(f.get(k) ?? "");
          run(() => addPeriod({ calendarId, kind, quarter: kind === "quarter" ? Number(g("quarter")) : null, startsOn: g("startsOn"), endsOn: g("endsOn") || g("startsOn"), title: g("title") }));
        }}
      >
        <Field label={t("kind")}>{(p) => <Select {...p} value={kind} onChange={(e) => setKind(e.target.value as Period["kind"])}>{(["quarter", "holiday", "day_off", "workday"] as const).map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}</Select>}</Field>
        {kind === "quarter" ? (
          <Field label={t("quarter")}>{(p) => <Select {...p} name="quarter" defaultValue="1">{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</Select>}</Field>
        ) : (
          <Field label={t("periodTitle")}>{(p) => <Input {...p} name="title" maxLength={120} />}</Field>
        )}
        <Field label={t("from")}>{(p) => <Input {...p} name="startsOn" type="date" required />}</Field>
        <Field label={t("to")}>{(p) => <Input {...p} name="endsOn" type="date" />}</Field>
        <div className="flex items-end"><Button type="submit" loading={pending} className="w-full"><CalendarPlus className="size-4" aria-hidden />{t("add")}</Button></div>
      </form>
      <p className="text-xs text-muted">{t(`kindHints.${kind}`)}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={() => run(() => addPublicHolidays(calendarId))}>{t("addHolidays")}</Button>
        <span className="text-xs text-muted">{t("addHolidaysHint")}</span>
      </div>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
