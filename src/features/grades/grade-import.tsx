"use client";
import { ImageUp, Link2, ScanText, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/card";
import { translateDynamic } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import { extractGrades, saveImportedGrades, type PreviewRow } from "./import-actions";

type Row = PreviewRow & { include: boolean; scoreText: string; maxText: string };
const MAX_SIDE = 2000;
const fmtNum = (n: number | null) => (n === null ? "" : Number.isInteger(n) ? String(n) : String(n));
const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));

/** Downscales a screenshot to JPEG in the browser: smaller upload, and photo metadata (EXIF) is dropped. */
async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  return blob ? new File([blob], "screenshot.jpg", { type: "image/jpeg" }) : file;
}

function rowValid(r: Row) {
  const s = num(r.scoreText);
  const m = num(r.maxText);
  return Boolean(r.subjectId) && Number.isFinite(s) && Number.isFinite(m) && m > 0 && s >= 0 && s <= m;
}

export function GradeImport({ subjects, quarter, aiReady, aiConsent }: { subjects: { id: string; name: string }[]; quarter: number; aiReady: boolean; aiConsent: boolean }) {
  const t = useTranslations("grades.import");
  const tg = useTranslations("grades");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [meta, setMeta] = useState<{ method: "ai" | "text"; note: string | null } | null>(null);
  const [error, setError] = useState<{ code: string; detail?: string } | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        choose(f);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open]);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function choose(f: File | null) {
    setError(null);
    setFile(f);
    setPreview(f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
    if (f) {
      setUrl("");
      setText("");
    }
  }

  function reset() {
    choose(null);
    setUrl("");
    setText("");
    setRows(null);
    setMeta(null);
    setError(null);
  }

  const recognise = () => {
    setError(null);
    setDone(null);
    start(async () => {
      const form = new FormData();
      form.set("quarter", String(quarter));
      if (file) form.set("file", await shrinkImage(file));
      else if (url.trim()) form.set("url", url.trim());
      else form.set("text", text);
      const res = await extractGrades(form).catch(() => ({ ok: false as const, error: "network", detail: undefined }));
      if (!res.ok) return setError({ code: res.error, detail: res.detail });
      setMeta({ method: res.method, note: res.note });
      setRows(res.rows.map((r) => ({ ...r, include: !r.duplicate && Boolean(r.subjectId) && r.maxScore !== null, scoreText: fmtNum(r.score), maxText: fmtNum(r.maxScore) })));
    });
  };

  const save = () => {
    const chosen = (rows ?? []).filter((r) => r.include && rowValid(r));
    if (chosen.length === 0) return;
    setError(null);
    start(async () => {
      const res = await saveImportedGrades(
        chosen.map((r) => ({ subjectId: r.subjectId!, kind: r.kind, score: num(r.scoreText), maxScore: num(r.maxText), date: r.date, title: r.title, quarter: r.quarter })),
      ).catch(() => ({ ok: false as const, error: "network" }));
      if (!res.ok) return setError({ code: res.error });
      setDone(res.saved);
      reset();
      setOpen(false);
      router.refresh();
    });
  };

  const patch = (i: number, p: Partial<Row>) =>
    setRows((rs) =>
      rs!.map((r, j) => {
        if (j !== i) return r;
        const next = { ...r, ...p };
        // Fixing a missing field selects the row; the student can still untick it.
        if (!("include" in p) && !rowValid(r) && rowValid(next) && !r.duplicate) next.include = true;
        return next;
      }),
    );

  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        <Button variant="secondary" onClick={() => setOpen(true)} className="self-start">
          <Sparkles className="size-4 text-accent-ink" aria-hidden />
          {t("open")}
        </Button>
        {done !== null && <p className="text-sm text-accent-ink" role="status">{t("saved", { n: done })}</p>}
      </div>
    );
  }

  const chosenCount = (rows ?? []).filter((r) => r.include && rowValid(r)).length;
  const errorText = error
    ? error.code === "fetch_failed"
      ? translateDynamic(t, `fetch.${error.detail}`, "fetch.generic")
      : error.code === "nothing_found" && error.detail
        ? `${t("errors.nothing_found")} ${error.detail}`
        : translateDynamic(t, `errors.${error.code}`, "errors.generic")
    : null;

  return (
    <section className="flex flex-col gap-4 rounded-card border border-accent/40 bg-surface p-5 shadow-card" aria-label={t("title")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-bold text-text">
            <Sparkles className="size-4 text-accent-ink" aria-hidden />
            {t("title")}
          </p>
          <p className="mt-1 text-sm text-muted">{t("description")}</p>
        </div>
        <button type="button" onClick={() => { reset(); setOpen(false); }} aria-label={tg("cancel")} className="rounded-control p-1.5 text-muted hover:bg-surface-2 hover:text-text">
          <X className="size-5" aria-hidden />
        </button>
      </div>

      {!aiReady && <Alert tone="warning">{t("aiOff")}</Alert>}
      {aiReady && !aiConsent && (
        <Alert tone="warning">
          {t("noConsent")}{" "}
          <Link href="/profile" className="font-semibold underline">
            {t("toProfile")}
          </Link>
        </Alert>
      )}

      {!rows && (
        <>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              choose(e.dataTransfer.files[0] ?? null);
            }}
            className={cn(
              "flex flex-col items-center gap-3 rounded-field border-2 border-dashed p-5 text-center",
              file ? "border-accent bg-accent-soft/30" : "border-border",
            )}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- local blob preview
              <img src={preview} alt={t("previewAlt")} className="max-h-48 rounded-lg object-contain" />
            ) : (
              <ImageUp className="size-8 text-muted" aria-hidden />
            )}
            <p className="text-sm text-text">{file ? file.name : t("drop")}</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>
                {file ? t("otherFile") : t("chooseFile")}
              </Button>
              {file && (
                <Button type="button" size="sm" variant="ghost" onClick={() => choose(null)}>
                  {t("removeFile")}
                </Button>
              )}
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/csv,text/plain"
              className="sr-only"
              data-testid="grade-file"
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
            />
          </div>

          {!file && (
            <>
              <label className="flex flex-col gap-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-text">
                  <Link2 className="size-4" aria-hidden />
                  {t("urlLabel")}
                </span>
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  type="url"
                  placeholder="https://…"
                  className="h-11 rounded-field border border-border bg-surface px-4 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-ring/40"
                />
              </label>
              {!url && (
                <label className="flex flex-col gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-text">
                    <ScanText className="size-4" aria-hidden />
                    {t("textLabel")}
                  </span>
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={4}
                    maxLength={30000}
                    placeholder={t("textPlaceholder")}
                    className="rounded-field border border-border bg-surface px-4 py-3 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-ring/40"
                  />
                </label>
              )}
            </>
          )}
          <p className="text-xs text-muted">{t("privacy")}</p>
          <Button onClick={recognise} loading={pending} disabled={!file && !url.trim() && !text.trim()} className="self-start">
            <Sparkles className="size-4" aria-hidden />
            {pending ? t("reading") : t("recognise")}
          </Button>
        </>
      )}

      {rows && (
        <>
          <Alert tone="accent">{meta?.method === "ai" ? t("checkAi") : t("checkText")}{meta?.note ? ` ${meta.note}` : ""}</Alert>
          <ul className="flex flex-col gap-2" data-testid="import-preview">
            {rows.map((r, i) => {
              const valid = rowValid(r);
              return (
                <li key={i} className={cn("flex flex-col gap-2 rounded-field border p-3", r.include && valid ? "border-accent/50 bg-accent-soft/20" : "border-border bg-surface-2/60")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="checkbox"
                      checked={r.include && valid}
                      disabled={!valid}
                      onChange={(e) => patch(i, { include: e.target.checked })}
                      aria-label={t("include")}
                      className="size-5 accent-[var(--color-accent)]"
                    />
                    <select
                      value={r.subjectId ?? ""}
                      onChange={(e) => patch(i, { subjectId: e.target.value || null })}
                      aria-label={tg("fields.subject")}
                      className={cn("h-9 min-w-0 flex-1 rounded-control border bg-surface px-2 text-sm", r.subjectId ? "border-border" : "border-warning")}
                    >
                      <option value="">{t("pickSubject")}</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <select value={r.kind} onChange={(e) => patch(i, { kind: e.target.value as "sor" | "soch" })} aria-label={tg("fields.kind")} className="h-9 rounded-control border border-border bg-surface px-2 text-sm font-semibold">
                      <option value="sor">{tg("kinds.sor")}</option>
                      <option value="soch">{tg("kinds.soch")}</option>
                    </select>
                    <span className="inline-flex items-center gap-1">
                      <input value={r.scoreText} onChange={(e) => patch(i, { scoreText: e.target.value })} inputMode="decimal" aria-label={tg("fields.score")} className="h-9 w-16 rounded-control border border-border bg-surface px-2 text-center text-sm font-bold tabular-nums" />
                      <span className="text-muted">/</span>
                      <input
                        value={r.maxText}
                        onChange={(e) => patch(i, { maxText: e.target.value })}
                        inputMode="decimal"
                        aria-label={tg("fields.maxScore")}
                        placeholder="?"
                        className={cn("h-9 w-16 rounded-control border bg-surface px-2 text-center text-sm font-bold tabular-nums", r.maxText ? "border-border" : "border-warning")}
                      />
                    </span>
                    <select value={r.quarter} onChange={(e) => patch(i, { quarter: Number(e.target.value) })} aria-label={tg("fields.quarter")} className="h-9 rounded-control border border-border bg-surface px-2 text-sm">
                      {[1, 2, 3, 4].map((q) => (
                        <option key={q} value={q}>
                          {tg("quarterShort", { n: q })}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    {r.subjectText && <span>{t("seenAs", { text: r.subjectText })}</span>}
                    {r.date && <span>· {r.date.split("-").reverse().join(".")}</span>}
                    {r.title && <span>· {r.title}</span>}
                    {r.duplicate && <Badge tone="warning">{t("duplicate")}</Badge>}
                    {!r.subjectId && <span className="text-warning">{t("needSubject")}</span>}
                    {!r.maxText && <span className="text-warning">{t("needMax")}</span>}
                  </p>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} loading={pending} disabled={chosenCount === 0}>
              {t("saveN", { n: chosenCount })}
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
