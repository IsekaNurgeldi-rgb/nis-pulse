"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { translateDynamic } from "@/i18n/dynamic";
import { FEEDBACK_PRIORITIES, FEEDBACK_STATUSES } from "@/lib/feedback";
import { addComment, markDuplicate, updateReport } from "./actions";

export function ReportControls({ id, status, priority }: { id: string; status: string; priority: string }) {
  const t = useTranslations("feedbackAdmin");
  const tf = useTranslations("feedback");
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [dup, setDup] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn().catch(() => ({ ok: false, error: "generic" }));
      if (!r.ok) setError(translateDynamic(t, `errors.${r.error}`, "errors.generic"));
      else after?.();
      router.refresh();
    });
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-muted">{t("status")}
          <select value={status} disabled={pending} onChange={(e) => run(() => updateReport({ id, status: e.target.value as (typeof FEEDBACK_STATUSES)[number] }))} className="h-9 rounded-control border border-border bg-surface px-2 text-sm text-text">
            {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{tf(`statuses.${s}`)}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted">{t("priority")}
          <select value={priority} disabled={pending} onChange={(e) => run(() => updateReport({ id, priority: e.target.value as (typeof FEEDBACK_PRIORITIES)[number] }))} className="h-9 rounded-control border border-border bg-surface px-2 text-sm text-text">
            {FEEDBACK_PRIORITIES.map((s) => <option key={s} value={s}>{t(`priorities.${s}`)}</option>)}
          </select>
        </label>
        {status !== "fixed" && <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => updateReport({ id, status: "fixed" }))}>{t("markFixed")}</Button>}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => addComment(id, comment), () => setComment("")); }}>
        <input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} placeholder={t("commentPlaceholder")} aria-label={t("commentPlaceholder")} className="h-9 min-w-0 flex-1 rounded-control border border-border bg-surface px-3 text-sm" />
        <Button size="sm" type="submit" variant="secondary" disabled={pending || !comment.trim()}>{t("addComment")}</Button>
      </form>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => markDuplicate(id, dup), () => setDup("")); }}>
        <input value={dup} onChange={(e) => setDup(e.target.value)} maxLength={9} placeholder="NP-XXXXXX" aria-label={t("duplicateOf")} className="h-9 w-36 rounded-control border border-border bg-surface px-3 text-sm uppercase" />
        <Button size="sm" type="submit" variant="ghost" disabled={pending || dup.trim().length < 9}>{t("merge")}</Button>
      </form>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
