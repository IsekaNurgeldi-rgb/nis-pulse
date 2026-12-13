"use client";
import { Bug, ImagePlus, Loader2, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { describeAgent, FEEDBACK_CATEGORIES, MAX_SCREENSHOT_BYTES, safeSection } from "@/lib/feedback";
import { submitFeedback } from "./actions";

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";

/**
 * Re-encodes the picked screenshot as JPEG in the browser: smaller, and it drops
 * all metadata (EXIF, GPS) before anything leaves the device.
 */
async function toJpeg(file: File): Promise<{ data: string; mime: "image/jpeg"; preview: string } | null> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 15 * 1024 * 1024) return null;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return null;
  for (const [maxSide, quality] of [[1600, 0.82], [1280, 0.72], [1000, 0.62]] as const) {
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", quality);
    const data = url.slice(url.indexOf(",") + 1);
    if ((data.length * 3) / 4 <= MAX_SCREENSHOT_BYTES) return { data, mime: "image/jpeg", preview: url };
  }
  return null;
}

export function FeedbackDialog({ trigger }: { trigger: (open: () => void) => React.ReactNode }) {
  const t = useTranslations("feedback");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof FEEDBACK_CATEGORIES)[number]>(pathname.startsWith("/schedule") ? "schedule" : pathname.startsWith("/grades") ? "grades" : pathname.startsWith("/ai") ? "ai" : pathname.startsWith("/focus") ? "focus" : "other");
  const [includeTech, setIncludeTech] = useState(true);
  const [shot, setShot] = useState<{ data: string; mime: "image/jpeg"; preview: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const agent = typeof navigator !== "undefined" ? describeAgent(navigator.userAgent) : { browser: "", os: "" };
  const tech = () => ({ section: safeSection(pathname), appVersion: APP_VERSION, browser: agent.browser, os: agent.os, screen: `${window.screen.width}×${window.screen.height}`, at: new Date().toISOString() });

  const reset = () => {
    setShot(null);
    setError(null);
    setSent(null);
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      {trigger(() => setOpen(true))}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/30" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] animate-sheet-up overflow-y-auto rounded-t-[24px] bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-pop outline-none sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[min(560px,92vw)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:animate-fade-in sm:rounded-card">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-lg font-bold text-text"><Bug className="size-5 text-accent-ink" aria-hidden />{t("title")}</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-muted">{t("description")}</Dialog.Description>
            </div>
            <Dialog.Close className="rounded-lg p-1.5 text-muted hover:text-text" aria-label={t("close")}><X className="size-5" /></Dialog.Close>
          </div>
          {sent ? (
            <div className="flex flex-col gap-3">
              <Alert tone="accent">{t("sent", { id: sent })}</Alert>
              <p className="text-sm text-muted">{t("sentHint")}</p>
              <Button className="self-start" onClick={() => setOpen(false)}>{t("done")}</Button>
            </div>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                setError(null);
                start(async () => {
                  const r = await submitFeedback({
                    category,
                    description: String(f.get("description") ?? ""),
                    expected: String(f.get("expected") ?? ""),
                    tech: includeTech ? tech() : null,
                    screenshot: shot ? { data: shot.data, mime: shot.mime } : null,
                    website: String(f.get("website") ?? ""),
                  }).catch(() => ({ ok: false as const, error: navigator.onLine ? "generic" : "offline" }));
                  if (!r.ok) return setError(translateDynamic(t, `errors.${r.error}`, "errors.generic"));
                  setSent(r.publicId ?? "—");
                });
              }}
            >
              <Field label={t("category")}>{(p) => <Select {...p} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>{FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{t(`categories.${c}`)}</option>)}</Select>}</Field>
              <Field label={t("problem")} hint={t("problemHint")}>{(p) => <textarea {...p} name="description" required minLength={10} maxLength={4000} rows={4} className="w-full rounded-field border border-border bg-surface px-4 py-3 text-[15px] outline-none focus:border-accent" />}</Field>
              <Field label={t("expected")}>{(p) => <textarea {...p} name="expected" maxLength={2000} rows={2} className="w-full rounded-field border border-border bg-surface px-4 py-3 text-[15px] outline-none focus:border-accent" />}</Field>
              <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-text">{t("screenshot")}</span>
                {shot ? (
                  <div className="relative self-start">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={shot.preview} alt={t("screenshotPreview")} className="max-h-40 rounded-control border border-border" />
                    <button type="button" onClick={() => setShot(null)} aria-label={t("removeScreenshot")} className="absolute -top-2 -right-2 rounded-full bg-surface p-1 text-muted shadow-card hover:text-danger"><X className="size-4" /></button>
                  </div>
                ) : (
                  <label className="inline-flex cursor-pointer items-center gap-2 self-start rounded-control border border-dashed border-border-strong px-3 py-2 text-sm text-muted hover:text-text">
                    <ImagePlus className="size-4" aria-hidden />{t("attach")}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; const r = await toJpeg(file); if (r) setShot(r); else setError(t("errors.bad_image")); }} />
                  </label>
                )}
                <p className="text-xs text-warning">{t("privacyWarning")}</p>
              </div>
              <label className="flex items-start gap-2 text-sm text-text">
                <input type="checkbox" checked={includeTech} onChange={(e) => setIncludeTech(e.target.checked)} className="mt-1 accent-[var(--accent)]" />
                <span>{t("tech")}<span className="mt-0.5 block text-xs text-muted">{t("techList")}</span></span>
              </label>
              {error && <Alert>{error}</Alert>}
              <div className="flex gap-2">
                <Button type="submit" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" aria-hidden />}{t("send")}</Button>
                <Dialog.Close asChild><Button type="button" variant="ghost">{t("cancel")}</Button></Dialog.Close>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
