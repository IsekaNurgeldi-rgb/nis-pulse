"use client";
import { Check, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import {
  addAssessment,
  addLesson,
  addSource,
  deleteSource,
  removeScheduleItem,
  setClassStatus,
  setIssueStatus,
  syncSource,
  uploadSourceFile,
} from "./actions";

type Outcome = { status: string; published?: number; review?: number; error?: string };

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return {
    pending,
    run: (fn: () => Promise<unknown>, after?: (r: unknown) => void) =>
      start(async () => {
        const r = await fn().catch(() => ({ ok: false, status: "failed", error: "network" }));
        after?.(r);
        router.refresh();
      }),
  };
}

function useOutcomeText() {
  const t = useTranslations("schoolAdmin");
  return (o: Outcome) => {
    if (o.status === "forbidden") return t("errors.forbidden");
    const base = translateDynamic(t, `importStatus.${o.status}`, "importStatus.failed");
    const counts = o.status === "success" || o.status === "needs_review" ? ` ${t("importCounts", { published: o.published ?? 0, review: o.review ?? 0 })}` : "";
    const err = o.error ? ` ${translateDynamic(t, `importErrors.${o.error.replace(/:.*/, "")}`, "importErrors.generic")}${o.error.includes(":") ? ` (${o.error.split(":")[1]})` : ""}` : "";
    return base + counts + err;
  };
}

export function SourceActions({ sourceId, schoolId, hasUrl }: { sourceId: string; schoolId: string; hasUrl: boolean }) {
  const t = useTranslations("schoolAdmin");
  const describe = useOutcomeText();
  const { pending, run } = useRun();
  const [message, setMessage] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {hasUrl && (
          <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => syncSource(sourceId, schoolId), (r) => setMessage(describe(r as Outcome)))}>
            <RefreshCw className="size-4" aria-hidden />
            {t("syncNow")}
          </Button>
        )}
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => file.current?.click()}>
          <Upload className="size-4" aria-hidden />
          {t("uploadCsv")}
        </Button>
        <input
          ref={file}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 2 * 1024 * 1024) return setMessage(t("importErrors.too_large"));
            const text = await f.text();
            run(() => uploadSourceFile(sourceId, schoolId, text), (r) => setMessage(describe(r as Outcome)));
          }}
        />
        <Button size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => run(() => deleteSource(sourceId, schoolId))}>
          <Trash2 className="size-4" aria-hidden />
          {t("deleteSource")}
        </Button>
      </div>
      {message && (
        <p role="status" className="text-sm font-medium text-text">
          {message}
        </p>
      )}
    </div>
  );
}

export function AddSourceForm({ schoolId }: { schoolId: string }) {
  const t = useTranslations("schoolAdmin");
  const { pending, run } = useRun();
  const [format, setFormat] = useState<"google_sheets" | "csv">("google_sheets");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="grid gap-4 md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const form = e.currentTarget;
        setError(null);
        run(
          () =>
            addSource({
              schoolId,
              title: String(f.get("title")),
              kind: String(f.get("kind")) as "lessons" | "assessments",
              format,
              url: String(f.get("url") ?? ""),
            }),
          (r) => {
            const res = r as { ok: boolean; error?: string };
            if (!res.ok) setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
            else form.reset();
          },
        );
      }}
    >
      <Field label={t("sourceTitle")}>{(p) => <Input {...p} name="title" required maxLength={120} placeholder={t("sourceTitlePlaceholder")} />}</Field>
      <Field label={t("sourceKind")}>
        {(p) => (
          <Select {...p} name="kind" defaultValue="lessons">
            <option value="lessons">{t("kinds.lessons")}</option>
            <option value="assessments">{t("kinds.assessments")}</option>
          </Select>
        )}
      </Field>
      <Field label={t("sourceFormat")}>
        {(p) => (
          <Select {...p} value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
            <option value="google_sheets">Google Sheets</option>
            <option value="csv">CSV</option>
          </Select>
        )}
      </Field>
      <Field label={t("sourceUrl")} hint={format === "google_sheets" ? t("sheetsHint") : t("csvHint")}>
        {(p) => <Input {...p} name="url" type="url" placeholder="https://…" />}
      </Field>
      {error && <Alert className="md:col-span-2">{error}</Alert>}
      <div className="md:col-span-2">
        <Button type="submit" loading={pending}>
          {t("addSource")}
        </Button>
      </div>
    </form>
  );
}

export function IssueActions({ issueId, schoolId }: { issueId: string; schoolId: string }) {
  const t = useTranslations("schoolAdmin");
  const { pending, run } = useRun();
  return (
    <div className="flex gap-1">
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setIssueStatus(issueId, schoolId, "resolved"))}>
        <Check className="size-4" aria-hidden />
        {t("resolve")}
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setIssueStatus(issueId, schoolId, "dismissed"))}>
        <X className="size-4" aria-hidden />
        {t("dismiss")}
      </Button>
    </div>
  );
}

export function ClassStatusButton({ classId, schoolId, status, children }: { classId: string; schoolId: string; status: "verified" | "archived"; children: ReactNode }) {
  const { pending, run } = useRun();
  return (
    <Button size="sm" variant={status === "verified" ? "secondary" : "ghost"} disabled={pending} onClick={() => run(() => setClassStatus(classId, schoolId, status))}>
      {children}
    </Button>
  );
}

export function RemoveItemButton({ schoolId, kind, id }: { schoolId: string; kind: "lesson" | "assessment"; id: string }) {
  const t = useTranslations("schoolAdmin");
  const { pending, run } = useRun();
  return (
    <button type="button" aria-label={t("remove")} disabled={pending} onClick={() => run(() => removeScheduleItem(schoolId, kind, id))} className="rounded-lg p-1.5 text-muted hover:text-danger">
      <Trash2 className="size-4" />
    </button>
  );
}

export function AddLessonForm({ schoolId, classId, subjects }: { schoolId: string; classId: string; subjects: { id: string; name: string }[] }) {
  const t = useTranslations("schoolAdmin");
  const tw = useTranslations("schedule");
  const { pending, run } = useRun();
  const [error, setError] = useState<string | null>(null);
  const days = tw("weekdaysShort").split(",");
  return (
    <form
      className="grid grid-cols-2 gap-3 md:grid-cols-7"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        setError(null);
        run(
          () => addLesson(schoolId, { classId, subjectId: f.subjectId, weekday: Number(f.weekday), period: Number(f.period), startsAt: f.startsAt, endsAt: f.endsAt, room: f.room }),
          (r) => {
            const res = r as { ok: boolean; error?: string };
            if (!res.ok) setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          },
        );
      }}
    >
      <select name="subjectId" required aria-label={t("fields.subject")} className="col-span-2 h-10 rounded-control border border-border bg-surface px-2 text-sm">
        {subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <select name="weekday" aria-label={t("fields.weekday")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm">
        {days.map((d, i) => (
          <option key={d} value={i + 1}>
            {d}
          </option>
        ))}
      </select>
      <input name="period" type="number" min={0} max={15} defaultValue={1} required aria-label={t("fields.period")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm" />
      <input name="startsAt" type="time" required aria-label={t("fields.start")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm" />
      <input name="endsAt" type="time" required aria-label={t("fields.end")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm" />
      <input name="room" maxLength={30} placeholder={t("fields.room")} aria-label={t("fields.room")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm" />
      <div className="col-span-2 flex items-center gap-3 md:col-span-7">
        <Button type="submit" size="sm" loading={pending}>
          {t("addLesson")}
        </Button>
        {error && <span className="text-sm text-danger">{error}</span>}
      </div>
    </form>
  );
}

export function AddAssessmentForm({ schoolId, classId, subjects }: { schoolId: string; classId: string; subjects: { id: string; name: string }[] }) {
  const t = useTranslations("schoolAdmin");
  const ts = useTranslations("schedule");
  const { pending, run } = useRun();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="grid grid-cols-2 gap-3 md:grid-cols-7"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        setError(null);
        run(
          () =>
            addAssessment(schoolId, {
              classId,
              subjectId: f.subjectId,
              kind: f.kind as "sor" | "soch",
              date: f.date,
              startsAt: f.startsAt,
              quarter: f.quarter as "",
              title: f.title,
              room: f.room,
            }),
          (r) => {
            const res = r as { ok: boolean; error?: string };
            if (!res.ok) setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          },
        );
      }}
    >
      <select name="kind" aria-label={t("fields.type")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm">
        <option value="sor">{ts("kinds.sor")}</option>
        <option value="soch">{ts("kinds.soch")}</option>
      </select>
      <select name="subjectId" required aria-label={t("fields.subject")} className="col-span-2 h-10 rounded-control border border-border bg-surface px-2 text-sm">
        {subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <input name="date" type="date" required aria-label={t("fields.date")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm" />
      <input name="startsAt" type="time" aria-label={t("fields.start")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm" />
      <select name="quarter" aria-label={t("fields.quarter")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm">
        <option value="">{t("fields.quarter")}</option>
        {[1, 2, 3, 4].map((q) => (
          <option key={q} value={q}>
            {ts("quarter", { n: q })}
          </option>
        ))}
      </select>
      <input name="title" maxLength={200} placeholder={t("fields.title")} aria-label={t("fields.title")} className="h-10 rounded-control border border-border bg-surface px-2 text-sm" />
      <input name="room" maxLength={30} placeholder={t("fields.room")} aria-label={t("fields.room")} className="hidden" />
      <div className="col-span-2 flex items-center gap-3 md:col-span-7">
        <Button type="submit" size="sm" loading={pending}>
          {t("addAssessment")}
        </Button>
        {error && <span className="text-sm text-danger">{error}</span>}
      </div>
    </form>
  );
}
