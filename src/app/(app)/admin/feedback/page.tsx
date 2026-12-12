import { ArrowLeft, Bug, ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { ReportControls } from "@/features/feedback/admin-controls";
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES } from "@/lib/feedback";
import { listReports } from "@/server/feedback";
import { requirePlatformAdmin } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("feedbackAdmin");
  return { title: t("title") };
}

export default async function FeedbackAdminPage({ searchParams }: { searchParams: Promise<{ status?: string; category?: string; sort?: string }> }) {
  const viewer = await requirePlatformAdmin();
  const sp = await searchParams;
  const [t, tf, format] = await Promise.all([getTranslations("feedbackAdmin"), getTranslations("feedback"), getFormatter()]);
  const reports = await listReports(viewer.user.id, sp);
  const select = "h-10 rounded-control border border-border bg-surface px-3 text-sm";
  return (
    <>
      <Link href="/admin" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t("back")}</Link>
      <PageHeader title={t("title")} description={t("description")} />
      <form action="/admin/feedback" className="mb-5 flex flex-wrap gap-2">
        <select name="status" defaultValue={sp.status ?? ""} aria-label={t("status")} className={select}>
          <option value="">{t("allStatuses")}</option>
          {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{tf(`statuses.${s}`)}</option>)}
        </select>
        <select name="category" defaultValue={sp.category ?? ""} aria-label={t("category")} className={select}>
          <option value="">{t("allCategories")}</option>
          {FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{tf(`categories.${c}`)}</option>)}
        </select>
        <select name="sort" defaultValue={sp.sort ?? "newest"} aria-label={t("sort")} className={select}>
          {(["newest", "oldest", "category", "priority"] as const).map((s) => <option key={s} value={s}>{t(`sorts.${s}`)}</option>)}
        </select>
        <button className="h-10 rounded-control bg-accent-soft px-3 text-sm font-semibold text-accent-ink">{t("apply")}</button>
      </form>
      {reports.length === 0 ? (
        <Card><EmptyState icon={<Bug className="size-6" aria-hidden />} title={t("empty")} /></Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {reports.map((r) => (
            <li key={r.id}>
              <Card className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-text">{r.publicId}</span>
                  <Badge>{tf(`categories.${r.category}`)}</Badge>
                  <Badge tone={r.status === "new" ? "warning" : r.status === "fixed" ? "accent" : "neutral"}>{tf(`statuses.${r.status}`)}</Badge>
                  {r.priority !== "normal" && <Badge tone={r.priority === "high" || r.priority === "critical" ? "warning" : "neutral"}>{t(`priorities.${r.priority}`)}</Badge>}
                  {r.duplicateOfPublicId && <Badge>{t("duplicateBadge", { id: r.duplicateOfPublicId })}</Badge>}
                  <span className="ml-auto text-xs text-muted">{format.dateTime(r.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{r.email ? ` · ${r.email}` : ""}</span>
                </div>
                <p className="text-[15px] whitespace-pre-wrap text-text">{r.description}</p>
                {r.expected && <p className="text-sm whitespace-pre-wrap text-muted"><span className="font-semibold">{t("expected")}</span> {r.expected}</p>}
                {r.techInfo && <p className="text-xs text-muted">{t("techLine", { section: r.techInfo.section, version: r.techInfo.appVersion, browser: r.techInfo.browser, os: r.techInfo.os, screen: r.techInfo.screen })}</p>}
                {r.hasScreenshot && <a href={`/api/feedback/${r.id}/screenshot`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-accent-ink"><ImageIcon className="size-4" aria-hidden />{t("screenshot")}</a>}
                {r.comments.length > 0 && (
                  <ul className="flex flex-col gap-1 rounded-field bg-surface-2 p-3 text-sm">
                    {r.comments.map((c) => <li key={c.id}><span className="text-xs text-muted">{format.dateTime(c.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span> {c.text}</li>)}
                  </ul>
                )}
                <ReportControls id={r.id} status={r.status} priority={r.priority} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
