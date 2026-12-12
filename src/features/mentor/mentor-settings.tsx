"use client";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { clearMentorMemory, correctMastery, deleteMastery, setPersonalization, setStudyMinutes } from "./actions";

type Row = { id: string; topic: string; subject: string; level: "unknown" | "needs_review" | "getting_there" | "confident"; practice: string; selfRating: number | null; nextReviewOn: string | null };

/** What the mentor stores about the student: visible, correctable, deletable, switchable. */
export function MentorSettings({ personalization, minutes, rows }: { personalization: boolean; minutes: number; rows: Row[] }) {
  const t = useTranslations("mentorSettings");
  const tl = useTranslations("mentor.levels");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mins, setMins] = useState(minutes);
  const [confirm, setConfirm] = useState(false);
  const run = (fn: () => Promise<unknown>) => start(async () => { await fn().catch(() => null); router.refresh(); });
  return (
    <div className="flex flex-col gap-5">
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" checked={personalization} disabled={pending} onChange={(e) => run(() => setPersonalization(e.target.checked))} className="mt-1 accent-[var(--accent)]" />
        <span><span className="font-semibold text-text">{t("personalization")}</span><span className="mt-0.5 block text-muted">{t("personalizationHint")}</span></span>
      </label>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => setStudyMinutes(mins)); }}>
        <label className="flex flex-col gap-1 text-sm font-semibold text-text">
          {t("minutes")}
          <input type="number" min={10} max={240} step={5} value={mins} onChange={(e) => setMins(Math.min(240, Math.max(10, Number(e.target.value) || 10)))} className="h-10 w-28 rounded-control border border-border bg-surface px-3 text-sm font-normal" />
        </label>
        <Button type="submit" size="sm" variant="secondary" disabled={pending || mins === minutes}>{t("save")}</Button>
      </form>
      <div>
        <p className="mb-2 text-sm font-semibold text-text">{t("stored")}</p>
        {rows.length === 0 ? <p className="text-sm text-muted">{t("empty")}</p> : (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-text">{r.topic} <span className="font-normal text-muted">· {r.subject}</span></p>
                  <p className="text-xs text-muted">{t("row", { practice: r.practice, next: r.nextReviewOn ?? "—" })}</p>
                </div>
                <Badge>{tl(r.level)}</Badge>
                <select aria-label={t("selfRating")} value={r.selfRating ?? ""} disabled={pending} onChange={(e) => run(() => correctMastery({ id: r.id, selfRating: e.target.value ? Number(e.target.value) : null }))} className="h-8 rounded-control border border-border bg-surface px-2 text-xs">
                  <option value="">{t("noRating")}</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{t("rating", { n })}</option>)}
                </select>
                <button type="button" aria-label={t("delete")} disabled={pending} onClick={() => run(() => deleteMastery(r.id))} className="rounded-control p-1.5 text-muted hover:text-danger"><Trash2 className="size-4" aria-hidden /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {rows.length > 0 && (confirm ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">{t("confirmClear")}</span>
          <Button size="sm" variant="danger" disabled={pending} onClick={() => { setConfirm(false); run(() => clearMentorMemory()); }}>{t("clear")}</Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>{t("cancel")}</Button>
        </div>
      ) : (
        <Button size="sm" variant="secondary" className="self-start" onClick={() => setConfirm(true)}>{t("clear")}</Button>
      ))}
    </div>
  );
}
