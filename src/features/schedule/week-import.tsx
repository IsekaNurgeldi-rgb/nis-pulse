"use client";
import { ImageUp, Link2, ScanText, Sparkles, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { translateDynamic } from "@/i18n/dynamic";
import type { DraftLesson } from "@/lib/schedule/parse-week";
import { normalizeOcrText } from "@/lib/ocr/normalize";
import { shrinkImage } from "@/lib/shrink-image";
import { cn } from "@/lib/utils";
import { parseWeek, saveWeek } from "./import-actions";

type Subject = { id: string; name: string };
const field = "h-9 rounded-control border border-border bg-surface px-2 text-sm";

/**
 * "Upload the whole week": one screenshot, photo, PDF, link or pasted table.
 * The AI (or the text parser) builds a draft, the student fixes it and saves.
 */
export function WeekImport({
  subjects,
  weekdayNames,
  hasLessons,
  aiReady,
  aiConsent,
  defaultOpen,
}: {
  subjects: Subject[];
  weekdayNames: string[];
  hasLessons: boolean;
  aiReady: boolean;
  aiConsent: boolean;
  defaultOpen: boolean;
}) {
  const t = useTranslations("schedule.import");
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [showText, setShowText] = useState(false);
  const [draft, setDraft] = useState<DraftLesson[] | null>(null);
  const [meta, setMeta] = useState<{ method: "ai" | "text"; note: string | null } | null>(null);
  const [mode, setMode] = useState<"replace" | "merge">("replace");
  const [error, setError] = useState<{ code: string; detail?: string } | null>(null);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  function choose(f: File | null) {
    setError(null);
    setFile(f);
    setPreview(f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  }

  useEffect(() => {
    if (!open || draft) return;
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        choose(f);
        return;
      }
      // A pasted link goes straight into the link field.
      const s = e.clipboardData?.getData("text") ?? "";
      if (/^https:\/\/\S+$/.test(s.trim()) && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setUrl(s.trim());
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, draft]);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const reset = () => {
    choose(null);
    setUrl("");
    setText("");
    setDraft(null);
    setMeta(null);
    setError(null);
  };

  const build = () => {
    setError(null);
    start(async () => {
      const form = new FormData();
      if (file && file.type.startsWith("image/") && !(aiReady && aiConsent)) {
        // No cloud AI: read the screenshot for free on the device; only the text goes on.
        // A grid timetable (days × lesson numbers) is read cell by cell; anything else as plain text.
        const { readScheduleGrid } = await import("@/lib/ocr/schedule-grid");
        const grid = await readScheduleGrid(file).catch(() => null);
        if (grid) form.set("text", grid);
        else {
          const { readImageText } = await import("@/lib/ocr/local-ocr");
          const ocr = await readImageText(file, ["rus", "eng", "kaz"]).catch(() => null);
          if (ocr === null) return setError({ code: "ocr_failed" });
          form.set("text", normalizeOcrText(ocr) || " ");
        }
      } else if (file) form.set("file", await shrinkImage(file));
      else if (url.trim()) form.set("url", url.trim());
      else form.set("text", text);
      const res = await parseWeek(form).catch(() => ({ ok: false as const, error: "network", detail: undefined }));
      if (!res.ok) return setError({ code: res.error, detail: res.detail });
      setMeta({ method: res.method, note: res.note });
      setDraft(res.lessons);
    });
  };

  const valid = (draft ?? []).filter((l) => l.subjectId && l.endsAt > l.startsAt);
  const save = () =>
    start(async () => {
      const res = await saveWeek(
        valid.map((l) => ({ weekday: l.weekday, period: l.period, startsAt: l.startsAt, endsAt: l.endsAt, subjectId: l.subjectId!, room: l.room })),
        hasLessons ? mode : "replace",
      ).catch(() => ({ ok: false as const, error: "network" }));
      if (!res.ok) return setError({ code: res.error });
      reset();
      setOpen(false);
      router.push("/schedule?view=week");
      router.refresh();
    });
  const patch = (i: number, p: Partial<DraftLesson>) => setDraft((d) => d!.map((l, j) => (j === i ? { ...l, ...p } : l)));

  if (!open) {
    return (
      <Button onClick={() => setOpen(true)} className="self-start">
        <Sparkles className="size-4" aria-hidden />
        {t("open")}
      </Button>
    );
  }

  const errorText = error
    ? error.code === "fetch_failed"
      ? translateDynamic(t, `fetch.${error.detail}`, "fetch.generic")
      : error.code === "nothing_found" && error.detail
        ? `${t("errors.nothing_found")} ${error.detail}`
        : translateDynamic(t, `errors.${error.code}`, "errors.generic")
    : null;
  const days = [...new Set((draft ?? []).map((l) => l.weekday))].sort();

  return (
    <section className="flex flex-col gap-4 rounded-card border-2 border-accent/50 bg-surface p-5 shadow-card" aria-label={t("title")} data-testid="week-import">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-text">
            <Sparkles className="size-5 text-accent-ink" aria-hidden />
            {t("title")}
          </h2>
          <p className="mt-1 text-sm text-muted">{t("description")}</p>
        </div>
        <button type="button" onClick={() => { reset(); setOpen(false); }} aria-label={t("close")} className="rounded-control p-1.5 text-muted hover:bg-surface-2 hover:text-text">
          <X className="size-5" aria-hidden />
        </button>
      </div>

      {!aiReady && <Alert tone="accent">{t("aiOff")}</Alert>}
      {aiReady && !aiConsent && (
        <Alert tone="warning">
          {t("noConsent")}{" "}
          <Link href="/profile" className="font-semibold underline">
            {t("toProfile")}
          </Link>
        </Alert>
      )}

      {!draft && (
        <>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              choose(e.dataTransfer.files[0] ?? null);
            }}
            onClick={() => !file && fileInput.current?.click()}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-3 rounded-field border-2 border-dashed p-6 text-center transition-colors",
              file ? "cursor-default border-accent bg-accent-soft/30" : "border-border hover:border-accent hover:bg-accent-soft/20",
            )}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- local blob preview
              <img src={preview} alt={t("previewAlt")} className="max-h-56 rounded-lg object-contain" />
            ) : (
              <ImageUp className="size-9 text-accent-ink" aria-hidden />
            )}
            <p className="text-[15px] font-semibold text-text">{file ? file.name : t("drop")}</p>
            {!file && <p className="text-sm text-muted">{t("dropHint")}</p>}
            {file && (
              <Button type="button" size="sm" variant="ghost" onClick={() => choose(null)}>
                {t("removeFile")}
              </Button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/csv,text/plain"
              className="sr-only"
              data-testid="week-file"
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
            />
          </div>

          {!file && (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-text">
                  <Link2 className="size-4" aria-hidden />
                  {t("urlLabel")}
                </span>
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  type="url"
                  placeholder="https://docs.google.com/spreadsheets/…"
                  className="h-11 rounded-field border border-border bg-surface px-4 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-ring/40"
                />
              </label>
              {showText ? (
                <label className="flex flex-col gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-text">
                    <ScanText className="size-4" aria-hidden />
                    {t("textLabel")}
                  </span>
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={6}
                    maxLength={30000}
                    placeholder={t("textPlaceholder")}
                    className="rounded-field border border-border bg-surface px-4 py-3 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-ring/40"
                  />
                </label>
              ) : (
                <button type="button" onClick={() => setShowText(true)} className="self-start text-sm font-semibold text-accent-ink hover:underline">
                  {t("orText")}
                </button>
              )}
            </div>
          )}
          <p className="text-xs text-muted">{t("privacy")}</p>
          <Button onClick={build} loading={pending} disabled={!file && !url.trim() && !text.trim()} size="lg" className="self-start">
            <Sparkles className="size-4" aria-hidden />
            {pending ? t("reading") : t("build")}
          </Button>
        </>
      )}

      {draft && (
        <>
          <Alert tone="accent">
            {meta?.method === "ai" ? t("checkAi") : t("checkText")}
            {meta?.note ? ` ${meta.note}` : ""}
          </Alert>
          <div className="grid gap-3 lg:grid-cols-2" data-testid="week-preview">
            {days.map((d) => (
              <div key={d} className="rounded-field border border-border p-3">
                <p className="mb-2 text-sm font-bold text-text">{weekdayNames[d - 1]}</p>
                <ul className="flex flex-col gap-2">
                  {draft.map((l, i) =>
                    l.weekday !== d ? null : (
                      <li key={i} className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="w-6 text-center text-sm font-bold text-muted">{l.period}</span>
                          <input type="time" value={l.startsAt} onChange={(e) => patch(i, { startsAt: e.target.value })} aria-label={t("start")} className={cn(field, "w-[6.25rem]")} />
                          <input type="time" value={l.endsAt} onChange={(e) => patch(i, { endsAt: e.target.value })} aria-label={t("end")} className={cn(field, "w-[6.25rem]")} />
                          <select
                            value={l.subjectId ?? ""}
                            onChange={(e) => patch(i, { subjectId: e.target.value || null })}
                            aria-label={t("subject")}
                            className={cn(field, "min-w-0 flex-1", !l.subjectId && "border-warning")}
                          >
                            <option value="">{t("pickSubject")}</option>
                            {subjects.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                          <input value={l.room} onChange={(e) => patch(i, { room: e.target.value })} placeholder={t("room")} aria-label={t("room")} maxLength={40} className={cn(field, "w-16")} />
                          <button type="button" onClick={() => setDraft((dr) => dr!.filter((_, j) => j !== i))} aria-label={t("removeLesson")} className="rounded-control p-1.5 text-muted hover:bg-danger/10 hover:text-danger">
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        </div>
                        {!l.subjectId && <p className="pl-8 text-xs text-warning">{t("unknownSubject", { text: l.subjectText })}</p>}
                      </li>
                    ),
                  )}
                </ul>
              </div>
            ))}
          </div>
          {hasLessons && (
            <div className="flex flex-col gap-2 text-sm" role="radiogroup" aria-label={t("modeLabel")}>
              {(["replace", "merge"] as const).map((m) => (
                <label key={m} className="flex items-center gap-2">
                  <input type="radio" name="week-mode" checked={mode === m} onChange={() => setMode(m)} className="size-4 accent-[var(--color-accent)]" />
                  {t(`mode.${m}`)}
                </label>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} loading={pending} disabled={valid.length === 0} size="lg">
              {t("save", { n: valid.length })}
            </Button>
            <Button variant="ghost" onClick={reset}>
              {t("again")}
            </Button>
          </div>
        </>
      )}

      {errorText && <Alert tone="danger">{errorText}</Alert>}
    </section>
  );
}
