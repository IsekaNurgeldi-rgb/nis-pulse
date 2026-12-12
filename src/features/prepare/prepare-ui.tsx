"use client";
import { Check, CircleAlert, ExternalLink, Loader2, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import type { PracticeQuestion } from "@/db/schema/prepare";
import { translateDynamic } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import { addMaterial, addTopic, deleteMaterial, deleteTopic, setTopicDone, startPractice, submitPractice } from "./actions";

type Topic = { id: string; title: string; done: boolean; weak: boolean };

export function TopicList({ assessmentId, topics }: { assessmentId: string; topics: Topic[] }) {
  const t = useTranslations("prepare");
  const router = useRouter();
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>) => start(async () => { await fn().catch(() => null); router.refresh(); });
  return (
    <div className="flex flex-col gap-2">
      {topics.length === 0 && <p className="text-sm text-muted">{t("topics.empty")}</p>}
      <ul className="flex flex-col gap-1">
        {topics.map((tp) => (
          <li key={tp.id} className="flex items-center gap-3 rounded-control px-2 py-1.5 hover:bg-surface-2">
            <button type="button" role="checkbox" aria-checked={tp.done} aria-label={t("topics.markDone", { title: tp.title })} disabled={pending}
              onClick={() => run(() => setTopicDone(tp.id, !tp.done))}
              className={cn("flex size-5 shrink-0 items-center justify-center rounded-md border", tp.done ? "border-accent bg-accent text-on-accent" : "border-border")}>
              {tp.done && <Check className="size-3.5" aria-hidden />}
            </button>
            <span className={cn("flex-1 text-sm", tp.done && "text-muted line-through")}>{tp.title}</span>
            {tp.weak && !tp.done && <Badge tone="warning"><CircleAlert className="size-3" aria-hidden />{t("topics.weak")}</Badge>}
            <button type="button" aria-label={t("topics.delete")} onClick={() => run(() => deleteTopic(tp.id))} className="text-muted hover:text-danger"><X className="size-4" aria-hidden /></button>
          </li>
        ))}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = value; setValue(""); run(() => addTopic(assessmentId, v)); }}>
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={200} placeholder={t("topics.add")} aria-label={t("topics.add")} className="h-10 min-w-0 flex-1 rounded-control border border-border bg-surface px-3 text-sm outline-none focus:border-accent" />
        <Button type="submit" size="sm" variant="secondary" disabled={!value.trim() || pending}><Plus className="size-4" aria-hidden />{t("topics.addShort")}</Button>
      </form>
    </div>
  );
}

const TYPES = ["video", "theory", "rules", "formulas", "notes", "practice", "test", "flashcards", "textbook", "mistakes"] as const;

export function MaterialForm({ subjects, defaultSubjectId, canClass, defaultTopic }: { subjects: { id: string; name: string }[]; defaultSubjectId?: string; canClass: boolean; defaultTopic?: string }) {
  const t = useTranslations("prepare");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <Button variant="secondary" size="sm" onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />{t("materials.add")}</Button>;
  return (
    <form className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const g = (k: string) => String(f.get(k) ?? "");
        setError(null);
        start(async () => {
          const res = await addMaterial({
            scope: g("scope") === "class" ? "class" : "personal",
            subjectId: g("subjectId"),
            title: g("title"),
            description: g("description"),
            topic: g("topic"),
            type: g("type") as (typeof TYPES)[number],
            language: g("language") as "ru",
            level: (g("level") || null) as "basic" | null,
            minutes: g("minutes") ? Number(g("minutes")) : null,
            source: g("source"),
            url: g("url"),
          }).catch(() => ({ ok: false as const, error: "network" }));
          if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          setOpen(false);
          router.refresh();
        });
      }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("materials.fields.title")}>{(p) => <Input {...p} name="title" required maxLength={200} />}</Field>
        <Field label={t("materials.fields.url")}>{(p) => <Input {...p} name="url" type="url" placeholder="https://…" />}</Field>
        <Field label={t("materials.fields.subject")}>{(p) => <Select {...p} name="subjectId" defaultValue={defaultSubjectId}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
        <Field label={t("materials.fields.type")}>{(p) => <Select {...p} name="type" defaultValue="theory">{TYPES.map((x) => <option key={x} value={x}>{t(`materials.types.${x}`)}</option>)}</Select>}</Field>
        <Field label={t("materials.fields.topic")}>{(p) => <Input {...p} name="topic" maxLength={200} defaultValue={defaultTopic} />}</Field>
        <Field label={t("materials.fields.language")}>{(p) => <Select {...p} name="language" defaultValue="ru"><option value="ru">Русский</option><option value="kk">Қазақша</option><option value="en">English</option></Select>}</Field>
        <Field label={t("materials.fields.level")}>{(p) => <Select {...p} name="level" defaultValue=""><option value="">—</option>{(["basic", "medium", "advanced"] as const).map((x) => <option key={x} value={x}>{t(`materials.levels.${x}`)}</option>)}</Select>}</Field>
        <Field label={t("materials.fields.minutes")}>{(p) => <Input {...p} name="minutes" type="number" min={1} max={600} />}</Field>
        <Field label={t("materials.fields.source")}>{(p) => <Input {...p} name="source" maxLength={200} placeholder={t("materials.fields.sourcePlaceholder")} />}</Field>
        {canClass && <Field label={t("materials.fields.scope")}>{(p) => <Select {...p} name="scope" defaultValue="personal"><option value="personal">{t("materials.scopes.personal")}</option><option value="class">{t("materials.scopes.class")}</option></Select>}</Field>}
      </div>
      <Field label={t("materials.fields.description")}>{(p) => <textarea {...p} name="description" rows={2} maxLength={1000} className="w-full rounded-field border border-border bg-surface px-4 py-3 text-[15px] outline-none focus:border-accent" />}</Field>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2"><Button type="submit" loading={pending}>{t("save")}</Button><Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("cancel")}</Button></div>
    </form>
  );
}

export function DeleteMaterial({ id }: { id: string }) {
  const t = useTranslations("prepare");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" aria-label={t("materials.delete")} disabled={pending} onClick={() => start(async () => { await deleteMaterial(id).catch(() => null); router.refresh(); })} className="rounded-control p-1.5 text-muted hover:text-danger">
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}

export function PracticeStarter({ assessmentId, disabled }: { assessmentId: string; disabled: boolean }) {
  const t = useTranslations("prepare");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const go = (m: "diagnostic" | "practice" | "mock") => {
    setError(null);
    setMode(m);
    start(async () => {
      const res = await startPractice(assessmentId, m).catch(() => ({ ok: false as const, error: "unavailable" }));
      if (res.ok) router.push(`/prepare/practice/${res.attemptId}`);
      else setError(translateDynamic(t, `errors.${res.error}`, "errors.unavailable"));
    });
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-3">
        {(["diagnostic", "practice", "mock"] as const).map((m) => (
          <button key={m} type="button" disabled={disabled || pending} onClick={() => go(m)}
            className="flex flex-col items-start gap-1 rounded-field border border-border p-4 text-left hover:border-accent hover:bg-accent-soft disabled:opacity-50">
            <span className="flex items-center gap-2 font-semibold text-text">{pending && mode === m && <Loader2 className="size-4 animate-spin" aria-hidden />}{t(`practice.modes.${m}`)}</span>
            <span className="text-xs text-muted">{t(`practice.modeHints.${m}`)}</span>
          </button>
        ))}
      </div>
      {pending && <p className="text-sm text-muted">{t("practice.generating")}</p>}
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

export function PracticeRunner({ attemptId, questions, answers, finished }: { attemptId: string; questions: PracticeQuestion[]; answers: (string | number | null)[] | null; finished: boolean }) {
  const t = useTranslations("prepare");
  const router = useRouter();
  const [values, setValues] = useState<(string | number | null)[]>(answers ?? questions.map(() => null));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (i: number, v: string | number) => setValues((a) => a.map((x, j) => (j === i ? v : x)));
  return (
    <form className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await submitPractice(attemptId, values).catch(() => ({ ok: false as const, error: "network" }));
          if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          router.refresh();
        });
      }}>
      {questions.map((q, i) => {
        const v = values[i];
        let verdict: boolean | null = null;
        if (finished) {
          if (q.kind === "choice") verdict = v === q.answer;
          else if (q.kind === "numeric") { const n = typeof v === "string" ? Number(v.replace(",", ".")) : v; verdict = typeof n === "number" && Number.isFinite(n) && Math.abs(n - q.answer) <= Math.max(q.tolerance, 1e-9); }
        }
        return (
          <fieldset key={i} className={cn("rounded-card border bg-surface p-5", finished && verdict === true && "border-accent", finished && verdict === false && "border-danger", (!finished || verdict === null) && "border-border")}>
            <legend className="sr-only">{t("practice.question", { n: i + 1 })}</legend>
            <p className="mb-1 text-xs font-semibold text-muted">{t("practice.question", { n: i + 1 })} · {q.topic}</p>
            <p className="mb-3 whitespace-pre-wrap text-[15px] text-text">{q.prompt}</p>
            {q.kind === "choice" && (
              <div className="flex flex-col gap-2">
                {q.options.map((o, k) => (
                  <label key={k} className={cn("flex cursor-pointer items-center gap-3 rounded-control border px-3 py-2 text-sm", v === k ? "border-accent bg-accent-soft" : "border-border", finished && k === q.answer && "border-accent")}>
                    <input type="radio" name={`q${i}`} checked={v === k} disabled={finished} onChange={() => set(i, k)} className="accent-[var(--accent)]" />
                    {o}
                  </label>
                ))}
              </div>
            )}
            {q.kind === "numeric" && <input inputMode="decimal" value={(v as string) ?? ""} disabled={finished} onChange={(e) => set(i, e.target.value)} aria-label={t("practice.answer")} placeholder={t("practice.answer")} className="h-10 w-40 rounded-control border border-border bg-surface px-3 text-sm" />}
            {q.kind === "open" && <textarea value={(v as string) ?? ""} disabled={finished} onChange={(e) => set(i, e.target.value)} rows={3} maxLength={4000} aria-label={t("practice.answer")} placeholder={t("practice.answer")} className="w-full rounded-field border border-border bg-surface px-3 py-2 text-sm" />}
            {finished && (
              <div className="mt-3 rounded-control bg-surface-2 p-3 text-sm">
                {verdict === true && <p className="font-semibold text-accent-ink">{t("practice.correct")}</p>}
                {verdict === false && <p className="font-semibold text-danger">{t("practice.wrong", { answer: q.kind === "choice" ? q.options[q.answer] : q.kind === "numeric" ? String(q.answer) : "" })}</p>}
                {q.kind === "open" && <p className="mb-1"><span className="font-semibold">{t("practice.sample")}</span> {q.sample}</p>}
                <p className="text-muted">{q.explanation}</p>
              </div>
            )}
          </fieldset>
        );
      })}
      {error && <Alert>{error}</Alert>}
      {!finished && <Button type="submit" loading={pending} className="self-start">{t("practice.submit")}</Button>}
    </form>
  );
}

export function ExternalLinkIcon() {
  return <ExternalLink className="size-3.5" aria-hidden />;
}
