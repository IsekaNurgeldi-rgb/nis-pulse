"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { rateItem } from "@/features/mentor/actions";

/**
 * After a focus session on a plan item the student rates their own understanding.
 * The timer alone never marks the topic as learned.
 */
export function UnderstandingCheck({ itemId, backHref, onDone }: { itemId: string; backHref: string; onDone: () => void }) {
  const t = useTranslations("focus.understanding");
  const router = useRouter();
  const [rating, setRating] = useState<number | null>(null);
  const [markDone, setMarkDone] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  if (saved) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-field bg-accent-soft px-4 py-3 text-sm text-accent-ink">
        <p>{t("saved")}</p>
        <Link href={backHref} className="font-semibold underline">{t("backToPlan")}</Link>
      </div>
    );
  }
  return (
    <div className="flex w-full max-w-md flex-col gap-3 rounded-field border border-border bg-surface p-4" role="group" aria-label={t("title")}>
      <p className="text-sm font-semibold text-text">{t("title")}</p>
      <div className="flex gap-1.5" role="radiogroup" aria-label={t("title")}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} onClick={() => setRating(n)} className={cn("flex-1 rounded-control border px-2 py-2 text-xs font-semibold", rating === n ? "border-accent bg-accent-soft text-accent-ink" : "border-border text-muted hover:text-text")}>
            <span className="block text-base">{n}</span>
            {t(`levels.${n as 1 | 2 | 3 | 4 | 5}`)}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={markDone} onChange={(e) => setMarkDone(e.target.checked)} className="accent-[var(--accent)]" />
        {t("markDone")}
      </label>
      <p className="text-xs text-muted">{t("note")}</p>
      <div className="flex gap-2">
        <Button size="sm" disabled={!rating || pending} loading={pending} onClick={() => start(async () => { const r = await rateItem(itemId, rating!, markDone).catch(() => ({ ok: false })); if (r.ok) setSaved(true); router.refresh(); })}>{t("save")}</Button>
        <Button size="sm" variant="ghost" onClick={onDone}>{t("later")}</Button>
      </div>
    </div>
  );
}
