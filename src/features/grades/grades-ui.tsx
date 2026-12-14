"use client";
import { Calculator, Check, ChevronDown, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { requiredSoch, type Entry, type Mark } from "@/lib/grades/nis";
import { parseScore } from "@/lib/grades/parse";
import { cn } from "@/lib/utils";
import { addGrade, deleteGrade, setTarget, updateGrade } from "./actions";

const noopSubscribe = () => () => {};
const lastMaxKey = (subjectId: string, kind: string) => `pulse.max.${subjectId}.${kind}`;
const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

/**
 * Fast manual entry: tap a subject, type "17/20", press Enter. The subject and
 * kind stay selected so a whole list of grades goes in without extra clicks.
 * The maximum is remembered per subject and kind.
 */
export function QuickGradeEntry({ subjects, mySubjectIds, quarter, today }: { subjects: { id: string; name: string }[]; mySubjectIds: string[]; quarter: number; today: string }) {
  const t = useTranslations("grades");
  const router = useRouter();
  const mine = mySubjectIds.map((id) => subjects.find((s) => s.id === id)).filter((s): s is { id: string; name: string } => Boolean(s)).slice(0, 12);
  const [selectedSubject, setSubjectId] = useState(mine[0]?.id ?? "");
  const subjectId = selectedSubject;
  const selectRef = useRef<HTMLSelectElement>(null);
  const [kind, setKind] = useState<"sor" | "soch">("sor");
  const [value, setValue] = useState("");
  const [more, setMore] = useState(false);
  const [date, setDate] = useState(today);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; text: string } | null>(null);
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const [maxVersion, bumpMax] = useState(0);
  const storedMax = useSyncExternalStore(
    noopSubscribe,
    () => (subjectId ? localStorage.getItem(lastMaxKey(subjectId, kind)) : null) + `#${maxVersion}`,
    () => null,
  );
  const rememberedMax = storedMax && Number(storedMax.split("#")[0]) > 0 ? Number(storedMax.split("#")[0]) : null;

  const parsed = parseScore(value);
  const max = parsed?.maxScore ?? rememberedMax;
  const percent = parsed && max ? Math.round((parsed.score / max) * 100) : null;

  const pick = (id: string) => {
    setSubjectId(id);
    setError(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const submit = () => {
    // A choice made before the page finished loading lives only in the DOM.
    const subjectId = selectedSubject || selectRef.current?.value || "";
    if (!subjectId) return setError(t("quick.pickSubject"));
    if (!parsed) return setError(t("quick.badScore"));
    if (!max) return setError(t("quick.needMax"));
    if (parsed.score > max) return setError(t("errors.score_above_max"));
    setError(null);
    const input = { subjectId, quarter, kind, score: parsed.score, maxScore: max, title, date: date || null };
    start(async () => {
      const res = await addGrade(input).catch(() => ({ ok: false as const, error: "network" }));
      if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
      localStorage.setItem(lastMaxKey(subjectId, kind), String(max));
      bumpMax((n) => n + 1);
      setSaved({ id: res.id ?? "", text: `${subjects.find((s) => s.id === subjectId)?.name ?? ""} · ${t(`kinds.${kind}`)} ${fmtNum(parsed.score)}/${fmtNum(max)}` });
      setValue("");
      setTitle("");
      inputRef.current?.focus();
      router.refresh();
    });
  };

  const chip = (active: boolean) =>
    cn(
      "h-9 rounded-full border px-3.5 text-sm font-semibold transition-colors",
      active ? "border-accent bg-accent text-on-accent" : "border-border bg-surface text-text hover:border-accent",
    );

  return (
    <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-card" aria-label={t("quick.title")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-bold text-text">{t("quick.title")}</p>
        <p className="text-xs text-muted">{t("quick.hint")}</p>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label={t("fields.subject")}>
        {mine.map((s) => (
          <button key={s.id} type="button" aria-pressed={s.id === subjectId} onClick={() => pick(s.id)} className={chip(s.id === subjectId)}>
            {s.name}
          </button>
        ))}
        <select
          ref={selectRef}
          aria-label={t("quick.otherSubject")}
          value={mine.some((s) => s.id === subjectId) ? "" : subjectId}
          onChange={(e) => e.target.value && pick(e.target.value)}
          className={cn(chip(Boolean(subjectId) && !mine.some((s) => s.id === subjectId)), "w-full max-w-full min-w-0 basis-full truncate pr-2 sm:w-56 sm:basis-auto")}
        >
          <option value="">{mine.length ? t("quick.otherSubject") : t("quick.chooseSubject")}</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="inline-flex rounded-control border border-border bg-surface-2 p-1" role="radiogroup" aria-label={t("fields.kind")}>
          {(["sor", "soch"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn("rounded-[10px] px-4 py-1.5 text-sm font-bold", kind === k ? (k === "soch" ? "bg-warning text-white dark:text-black" : "bg-accent text-on-accent") : "text-muted")}
            >
              {t(`kinds.${k}`)}
            </button>
          ))}
        </div>
        <div className="relative min-w-40 flex-1">
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              // Enter saves even while the previous save is still finishing (the button is busy then).
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            aria-label={t("quick.scoreLabel")}
            placeholder={rememberedMax ? t("quick.placeholderWithMax", { max: fmtNum(rememberedMax) }) : t("quick.placeholder")}
            className="h-12 w-full rounded-field border border-border bg-surface px-4 text-lg font-bold tabular-nums text-text outline-none placeholder:text-base placeholder:font-normal placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-ring/40"
          />
          {parsed && parsed.maxScore === null && rememberedMax && (
            <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-base font-bold text-muted">/ {fmtNum(rememberedMax)}</span>
          )}
        </div>
        <Button type="submit" loading={pending} className="h-12">
          <Plus className="size-4" aria-hidden />
          {t("save")}
        </Button>
      </form>

      <div className="flex min-h-5 flex-wrap items-center justify-between gap-2 text-sm" aria-live="polite">
        {percent !== null && parsed && max && parsed.score <= max ? (
          <span className="text-muted">
            {t("quick.preview", { percent })}
          </span>
        ) : (
          <span />
        )}
        <button type="button" onClick={() => setMore((m) => !m)} className="text-sm font-semibold text-accent-ink hover:underline" aria-expanded={more}>
          {more ? t("quick.less") : t("quick.more")}
        </button>
      </div>

      {more && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("fields.date")}>{(p) => <Input {...p} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label={t("fields.title")}>{(p) => <Input {...p} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder={t("fields.titlePlaceholder")} />}</Field>
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}
      {saved && !error && (
        <div className="flex items-center justify-between gap-2 rounded-field bg-accent-soft px-3 py-2 text-sm text-accent-ink">
          <span className="flex items-center gap-1.5">
            <Check className="size-4" aria-hidden />
            {t("quick.saved", { what: saved.text })}
          </span>
          {saved.id && (
            <button
              type="button"
              className="font-semibold hover:underline"
              onClick={() =>
                start(async () => {
                  await deleteGrade(saved.id).catch(() => null);
                  setSaved(null);
                  router.refresh();
                })
              }
            >
              {t("quick.undo")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** One entry in a subject card; tap the score to fix it in place. */
export function GradeEntryRow({
  entry,
  subjectId,
}: {
  entry: { id: string; kind: "sor" | "soch"; score: number; maxScore: number; title: string | null; date: string | null; quarter: number };
  subjectId: string;
}) {
  const t = useTranslations("grades");
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState(entry.kind);
  const [value, setValue] = useState(`${fmtNum(entry.score)}/${fmtNum(entry.maxScore)}`);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!editing) {
    return (
      <li className="flex items-center gap-3 py-2 text-sm">
        <Badge tone={entry.kind === "soch" ? "warning" : "neutral"}>{t(`kinds.${entry.kind}`)}</Badge>
        <span className="min-w-0 flex-1 truncate text-text">
          {entry.title ?? ""}
          {entry.date && <span className="text-muted"> {entry.date.split("-").reverse().slice(0, 2).join(".")}</span>}
        </span>
        <button type="button" onClick={() => setEditing(true)} className="rounded-control px-1.5 py-0.5 font-semibold tabular-nums hover:bg-accent-soft" aria-label={t("editEntry")}>
          {fmtNum(entry.score)} / {fmtNum(entry.maxScore)}
        </button>
        <DeleteGrade id={entry.id} label={t("delete")} />
      </li>
    );
  }
  const save = () => {
    const p = parseScore(value);
    if (!p || p.maxScore === null) return setError(t("quick.badScore"));
    setError(null);
    start(async () => {
      const res = await updateGrade(entry.id, { subjectId, quarter: entry.quarter, kind, score: p.score, maxScore: p.maxScore!, title: entry.title ?? "", date: entry.date }).catch(() => ({
        ok: false as const,
        error: "network",
      }));
      if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
      setEditing(false);
      router.refresh();
    });
  };
  return (
    <li className="flex flex-col gap-2 py-2 text-sm">
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
      >
        <select value={kind} onChange={(e) => setKind(e.target.value as "sor" | "soch")} aria-label={t("fields.kind")} className="h-9 rounded-control border border-border bg-surface px-2 text-sm">
          <option value="sor">{t("kinds.sor")}</option>
          <option value="soch">{t("kinds.soch")}</option>
        </select>
        <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" aria-label={t("quick.scoreLabel")} className="h-9 min-w-0 flex-1 rounded-control border border-accent bg-surface px-3 font-semibold tabular-nums outline-none" />
        <Button type="submit" size="sm" loading={pending} aria-label={t("save")}>
          <Check className="size-4" aria-hidden />
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} aria-label={t("cancel")}>
          <X className="size-4" aria-hidden />
        </Button>
      </form>
      {error && <p className="text-danger">{error}</p>}
    </li>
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
/** persist=false (NIS Connect): the goal stays in memory and is not saved to the account. */
export function SochCalculator({ subjectId, entries, target, persist = true }: { subjectId: string; entries: Entry[]; target: Mark | null; persist?: boolean }) {
  const t = useTranslations("grades");
  const router = useRouter();
  const [goal, setGoal] = useState<Mark>(target ?? 5);
  const [max, setMax] = useState("30");
  const [, start] = useTransition();
  const maxNum = Number(max.replace(",", "."));
  const res = maxNum > 0 ? requiredSoch(entries, maxNum, goal) : null;
  const summary = !res ? t("calc.badMax")
    : res.status === "no_sor" ? t("calc.noSor")
    : res.status === "reached" ? t("calc.reached", { mark: goal })
    : res.status === "impossible" ? t("calc.impossible", { mark: goal, best: res.best })
    : t("calc.needs", { score: res.score, max: maxNum, percent: res.percentOfMax, mark: goal });
  // Folded to one line: the result is what matters; target and СОЧ max open on tap.
  return (
    <details className="group rounded-field bg-surface-2 px-4 py-3">
      <summary className="flex cursor-pointer list-none items-start gap-2 text-sm [&::-webkit-details-marker]:hidden">
        <Calculator className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="font-bold text-text">{t("calc.title")}</span>
          <span className="mt-0.5 block text-text" aria-live="polite">{summary}</span>
        </span>
        <ChevronDown className="mt-0.5 size-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-muted">{t("calc.target")}</span>
          <select
            value={goal}
            onChange={(e) => {
              const v = Number(e.target.value) as Mark;
              setGoal(v);
              if (persist) start(async () => { await setTarget(subjectId, v).catch(() => null); router.refresh(); });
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
    </details>
  );
}
