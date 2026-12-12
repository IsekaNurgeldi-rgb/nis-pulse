"use client";
import { Calculator, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { requiredSoch, type Entry, type Mark } from "@/lib/grades/nis";
import { addGrade, deleteGrade, setTarget } from "./actions";

export function GradeForm({ subjects, quarter }: { subjects: { id: string; name: string }[]; quarter: number }) {
  const t = useTranslations("grades");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <Button onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden />
        {t("add")}
      </Button>
    );
  }
  return (
    <form
      className="flex w-full flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const input = {
          subjectId: String(f.get("subjectId")),
          quarter: Number(f.get("quarter")),
          kind: String(f.get("kind")) as "sor" | "soch",
          score: Number(String(f.get("score")).replace(",", ".")),
          maxScore: Number(String(f.get("maxScore")).replace(",", ".")),
          title: String(f.get("title") ?? ""),
          date: String(f.get("date") ?? "") || null,
        };
        setError(null);
        start(async () => {
          const res = await addGrade(input).catch(() => ({ ok: false as const, error: "network" }));
          if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <p className="font-bold text-text">{t("newEntry")}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("fields.subject")}>
          {(p) => (
            <Select {...p} name="subjectId" required>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("fields.kind")}>
          {(p) => (
            <Select {...p} name="kind" defaultValue="sor">
              <option value="sor">{t("kinds.sor")}</option>
              <option value="soch">{t("kinds.soch")}</option>
            </Select>
          )}
        </Field>
        <Field label={t("fields.quarter")}>
          {(p) => (
            <Select {...p} name="quarter" defaultValue={String(quarter)}>
              {[1, 2, 3, 4].map((q) => (
                <option key={q} value={q}>
                  {t("quarterN", { n: q })}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("fields.score")}>{(p) => <Input {...p} name="score" inputMode="decimal" required pattern="\d+([.,]\d{1,2})?" />}</Field>
        <Field label={t("fields.maxScore")}>{(p) => <Input {...p} name="maxScore" inputMode="decimal" required pattern="\d+([.,]\d{1,2})?" />}</Field>
        <Field label={t("fields.date")}>{(p) => <Input {...p} name="date" type="date" />}</Field>
      </div>
      <Field label={t("fields.title")}>{(p) => <Input {...p} name="title" maxLength={200} placeholder={t("fields.titlePlaceholder")} />}</Field>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" loading={pending}>
          {t("save")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

export function DeleteGrade({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-label={label}
      disabled={pending}
      onClick={() => start(async () => { await deleteGrade(id).catch(() => null); router.refresh(); })}
      className="rounded-control p-1.5 text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-50"
    >
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}

/** "What do I need on the СОЧ?" — computed in the browser from the official formula. */
export function SochCalculator({ subjectId, entries, target }: { subjectId: string; entries: Entry[]; target: Mark | null }) {
  const t = useTranslations("grades");
  const router = useRouter();
  const [goal, setGoal] = useState<Mark>(target ?? 5);
  const [max, setMax] = useState("30");
  const [, start] = useTransition();
  const maxNum = Number(max.replace(",", "."));
  const res = maxNum > 0 ? requiredSoch(entries, maxNum, goal) : null;
  return (
    <div className="rounded-field bg-surface-2 p-4">
      <p className="mb-3 flex items-center gap-2 text-sm font-bold text-text">
        <Calculator className="size-4 text-accent-ink" aria-hidden />
        {t("calc.title")}
      </p>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-muted">{t("calc.target")}</span>
          <select
            value={goal}
            onChange={(e) => {
              const v = Number(e.target.value) as Mark;
              setGoal(v);
              start(async () => { await setTarget(subjectId, v).catch(() => null); router.refresh(); });
            }}
            className="h-10 rounded-control border border-border bg-surface px-3"
          >
            {[5, 4, 3].map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted">{t("calc.sochMax")}</span>
          <input value={max} onChange={(e) => setMax(e.target.value)} inputMode="decimal" className="h-10 w-24 rounded-control border border-border bg-surface px-3" />
        </label>
      </div>
      <p className="mt-3 text-sm text-text" aria-live="polite">
        {!res ? t("calc.badMax")
          : res.status === "no_sor" ? t("calc.noSor")
          : res.status === "reached" ? t("calc.reached", { mark: goal })
          : res.status === "impossible" ? t("calc.impossible", { mark: goal, best: res.best })
          : t("calc.needs", { score: res.score, max: maxNum, percent: res.percentOfMax, mark: goal })}
      </p>
    </div>
  );
}
