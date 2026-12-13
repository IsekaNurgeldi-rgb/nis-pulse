"use client";
import { Check, EyeOff, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import type { AssessmentView, LessonView } from "@/server/schedule";
import { removeAssessment, removeLesson, resetLesson, restoreHiddenAssessments, savePersonalAssessment, savePersonalLesson, type ActionResult } from "./actions";

type Subject = { id: string; name: string };
type Slot = { weekday: number; period: number };
const hm = (t: string) => t.slice(0, 5);
const addMin = (t: string, n: number) => {
  const m = Math.min(23 * 60 + 59, Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + n);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

function useAction() {
  const t = useTranslations("schedule.edit");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult>, after?: () => void) => {
    setError(null);
    start(async () => {
      const res = await fn().catch(() => ({ ok: false as const, error: "network" }));
      if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
      after?.();
      router.refresh();
    });
  };
  return { pending, error, run };
}

export function ScheduleEditor({
  lessons,
  classLessons,
  hiddenSlots,
  assessments,
  hiddenAssessments,
  subjects,
  weekdayNames,
  today,
}: {
  lessons: LessonView[];
  classLessons: LessonView[];
  hiddenSlots: Slot[];
  assessments: AssessmentView[];
  hiddenAssessments: number;
  subjects: Subject[];
  weekdayNames: string[];
  today: string;
}) {
  const t = useTranslations("schedule.edit");
  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => d <= 6 || lessons.some((l) => l.weekday === d));
  return (
    <div className="flex flex-col gap-8">
      <Alert tone="accent">{t("privacyNote")}</Alert>
      <section>
        <h2 className="mb-3 text-lg font-bold text-text">{t("lessonsTitle")}</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {days.map((d) => (
            <DayEditor
              key={d}
              weekday={d}
              name={weekdayNames[d - 1]}
              lessons={lessons.filter((l) => l.weekday === d)}
              classLessons={classLessons.filter((l) => l.weekday === d)}
              hidden={hiddenSlots.filter((s) => s.weekday === d)}
              subjects={subjects}
            />
          ))}
        </div>
      </section>
      <AssessmentsEditor items={assessments} hiddenCount={hiddenAssessments} subjects={subjects} today={today} />
    </div>
  );
}

function DayEditor({
  weekday,
  name,
  lessons,
  classLessons,
  hidden,
  subjects,
}: {
  weekday: number;
  name: string;
  lessons: LessonView[];
  classLessons: LessonView[];
  hidden: Slot[];
  subjects: Subject[];
}) {
  const t = useTranslations("schedule.edit");
  const ts = useTranslations("schedule");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const { pending, error, run } = useAction();
  const last = lessons.at(-1);
  const fresh = {
    weekday,
    period: last ? Math.min(15, last.period + 1) : 1,
    startsAt: last ? addMin(hm(last.endsAt), 10) : "08:00",
    endsAt: last ? addMin(hm(last.endsAt), 50) : "08:40",
  };
  return (
    <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 shadow-card" data-testid={`day-${weekday}`}>
      <h3 className="text-sm font-bold text-text">{name}</h3>
      {lessons.length === 0 && editing !== "new" && <p className="text-sm text-muted">{ts("noLessonsDay")}</p>}
      <ul className="flex flex-col gap-2">
        {lessons.map((l) => {
          const overClass = l.source === "personal" && classLessons.some((c) => c.period === l.period);
          return editing === l.id ? (
            <li key={l.id}>
              <LessonForm subjects={subjects} initial={{ ...l, startsAt: hm(l.startsAt), endsAt: hm(l.endsAt) }} from={{ weekday, period: l.period }} onClose={() => setEditing(null)} />
            </li>
          ) : (
            <li key={l.id} className="flex items-center gap-3 rounded-field bg-surface-2 px-3 py-2">
              <div className="w-12 shrink-0 text-xs tabular-nums">
                <p className="font-bold text-text">{hm(l.startsAt)}</p>
                <p className="text-muted">{hm(l.endsAt)}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-text">{l.subject}</p>
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  {ts("period", { n: l.period })}
                  {l.room && <> · {l.room}</>}
                  {l.source === "personal" && <Badge tone="accent">{overClass ? t("changed") : t("mine")}</Badge>}
                </p>
              </div>
              <IconButton label={t("editLesson")} onClick={() => setEditing(l.id)} disabled={pending}>
                <Pencil className="size-4" />
              </IconButton>
              {overClass && (
                <IconButton label={t("resetLesson")} onClick={() => run(() => resetLesson(weekday, l.period))} disabled={pending}>
                  <RotateCcw className="size-4" />
                </IconButton>
              )}
              <IconButton label={t("removeLesson")} danger onClick={() => run(() => removeLesson(weekday, l.period))} disabled={pending}>
                <Trash2 className="size-4" />
              </IconButton>
            </li>
          );
        })}
        {hidden.map((h) => {
          const c = classLessons.find((x) => x.period === h.period);
          return (
            <li key={`h${h.period}`} className="flex items-center gap-3 rounded-field border border-dashed border-border px-3 py-2 text-sm text-muted">
              <EyeOff className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                {t("hiddenLesson", { n: h.period, subject: c?.subject ?? "—" })}
              </span>
              <button type="button" disabled={pending} onClick={() => run(() => resetLesson(weekday, h.period))} className="text-xs font-semibold text-accent-ink hover:underline">
                {t("restore")}
              </button>
            </li>
          );
        })}
      </ul>
      {editing === "new" ? (
        <LessonForm subjects={subjects} initial={{ ...fresh, subjectId: "", room: "" }} from={null} onClose={() => setEditing(null)} />
      ) : (
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="mt-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-control border border-dashed border-border text-sm font-semibold text-muted hover:border-accent hover:text-accent-ink"
        >
          <Plus className="size-4" aria-hidden />
          {t("addLesson")}
        </button>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
    </section>
  );
}

function IconButton({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn("rounded-control p-1.5 text-muted disabled:opacity-50", danger ? "hover:bg-danger/10 hover:text-danger" : "hover:bg-accent-soft hover:text-accent-ink")}
    >
      {children}
    </button>
  );
}

function LessonForm({
  subjects,
  initial,
  from,
  onClose,
}: {
  subjects: Subject[];
  initial: { weekday: number; period: number; startsAt: string; endsAt: string; subjectId: string; room: string | null };
  from: Slot | null;
  onClose: () => void;
}) {
  const t = useTranslations("schedule.edit");
  const { pending, error, run } = useAction();
  return (
    <form
      className="flex flex-col gap-3 rounded-field border border-accent/40 bg-accent-soft/30 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(
          () =>
            savePersonalLesson({
              weekday: initial.weekday,
              period: Number(f.get("period")),
              subjectId: String(f.get("subjectId")),
              startsAt: String(f.get("startsAt")),
              endsAt: String(f.get("endsAt")),
              room: String(f.get("room") ?? ""),
              from,
            }),
          onClose,
        );
      }}
    >
      <Field label={t("subject")}>
        {(p) => (
          <Select {...p} name="subjectId" defaultValue={initial.subjectId} required autoFocus>
            <option value="" disabled>
              {t("chooseSubject")}
            </option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-[4.5rem_1fr_1fr] gap-2">
        <Field label={t("period")}>{(p) => <Input {...p} name="period" type="number" min={0} max={15} defaultValue={initial.period} required className="h-11 px-3" />}</Field>
        <Field label={t("start")}>{(p) => <Input {...p} name="startsAt" type="time" defaultValue={initial.startsAt} required className="h-11 px-2" />}</Field>
        <Field label={t("end")}>{(p) => <Input {...p} name="endsAt" type="time" defaultValue={initial.endsAt} required className="h-11 px-2" />}</Field>
      </div>
      <Field label={t("room")}>{(p) => <Input {...p} name="room" maxLength={40} defaultValue={initial.room ?? ""} className="h-11" />}</Field>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={pending}>
          <Check className="size-4" aria-hidden />
          {t("save")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          <X className="size-4" aria-hidden />
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

function AssessmentsEditor({ items, hiddenCount, subjects, today }: { items: AssessmentView[]; hiddenCount: number; subjects: Subject[]; today: string }) {
  const t = useTranslations("schedule.edit");
  const ts = useTranslations("schedule");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const { pending, error, run } = useAction();
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-text">{t("assessmentsTitle")}</h2>
        {hiddenCount > 0 && (
          <button type="button" disabled={pending} onClick={() => run(() => restoreHiddenAssessments())} className="text-sm font-semibold text-accent-ink hover:underline">
            {t("restoreHidden", { n: hiddenCount })}
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 shadow-card">
        {items.length === 0 && editing !== "new" && <p className="text-sm text-muted">{t("noAssessments")}</p>}
        <ul className="flex flex-col gap-2">
          {items.map((a) =>
            editing === a.id ? (
              <li key={a.id}>
                <AssessmentForm subjects={subjects} initial={a} onClose={() => setEditing(null)} />
              </li>
            ) : (
              <li key={a.id} className="flex items-center gap-3 rounded-field bg-surface-2 px-3 py-2 text-sm">
                <Badge tone={a.kind === "soch" ? "warning" : "accent"}>{ts(`kinds.${a.kind}`)}</Badge>
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-semibold text-text">{a.subject}</span>
                  <span className="text-muted"> · {a.date.split("-").reverse().join(".")}{a.startsAt ? ` ${hm(a.startsAt)}` : ""}{a.title ? ` · ${a.title}` : ""}</span>
                </span>
                {a.source === "personal" && <Badge>{a.classAssessmentId ? t("changed") : t("mine")}</Badge>}
                <IconButton label={t("editAssessment")} onClick={() => setEditing(a.id)} disabled={pending}>
                  <Pencil className="size-4" />
                </IconButton>
                <IconButton
                  label={t("removeAssessment")}
                  danger
                  disabled={pending}
                  onClick={() => run(() => removeAssessment(a.classAssessmentId ? { classAssessmentId: a.classAssessmentId } : { personalId: a.personalId }))}
                >
                  <Trash2 className="size-4" />
                </IconButton>
              </li>
            ),
          )}
        </ul>
        {editing === "new" ? (
          <AssessmentForm subjects={subjects} initial={{ date: today }} onClose={() => setEditing(null)} />
        ) : (
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="mt-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-control border border-dashed border-border text-sm font-semibold text-muted hover:border-accent hover:text-accent-ink"
          >
            <Plus className="size-4" aria-hidden />
            {t("addAssessment")}
          </button>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </section>
  );
}

function AssessmentForm({ subjects, initial, onClose }: { subjects: Subject[]; initial: Partial<AssessmentView>; onClose: () => void }) {
  const t = useTranslations("schedule.edit");
  const ts = useTranslations("schedule");
  const { pending, error, run } = useAction();
  return (
    <form
      className="flex flex-col gap-3 rounded-field border border-accent/40 bg-accent-soft/30 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const q = String(f.get("quarter") ?? "");
        run(
          () =>
            savePersonalAssessment({
              personalId: initial.personalId ?? null,
              overridesId: initial.personalId ? null : (initial.classAssessmentId ?? null),
              subjectId: String(f.get("subjectId")),
              kind: String(f.get("kind")) as "sor" | "soch",
              date: String(f.get("date")),
              startsAt: String(f.get("startsAt") ?? "") || null,
              title: String(f.get("title") ?? ""),
              quarter: q ? Number(q) : null,
            }),
          onClose,
        );
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("subject")}>
          {(p) => (
            <Select {...p} name="subjectId" defaultValue={initial.subjectId ?? ""} required autoFocus>
              <option value="" disabled>
                {t("chooseSubject")}
              </option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("kind")}>
          {(p) => (
            <Select {...p} name="kind" defaultValue={initial.kind ?? "sor"}>
              <option value="sor">{ts("kinds.sor")}</option>
              <option value="soch">{ts("kinds.soch")}</option>
            </Select>
          )}
        </Field>
        <Field label={t("date")}>{(p) => <Input {...p} name="date" type="date" defaultValue={initial.date} required className="h-11" />}</Field>
        <Field label={t("start")}>{(p) => <Input {...p} name="startsAt" type="time" defaultValue={initial.startsAt ? hm(initial.startsAt) : ""} className="h-11" />}</Field>
        <Field label={t("quarter")}>
          {(p) => (
            <Select {...p} name="quarter" defaultValue={initial.quarter ? String(initial.quarter) : ""}>
              <option value="">—</option>
              {[1, 2, 3, 4].map((q) => (
                <option key={q} value={q}>
                  {ts("quarter", { n: q })}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("topic")}>{(p) => <Input {...p} name="title" maxLength={200} defaultValue={initial.title ?? ""} className="h-11" />}</Field>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={pending}>
          <Check className="size-4" aria-hidden />
          {t("save")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          <X className="size-4" aria-hidden />
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
