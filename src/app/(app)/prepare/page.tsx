import { BookOpen, CalendarClock, GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { MaterialList } from "@/features/prepare/material-list";
import { MaterialForm } from "@/features/prepare/prepare-ui";
import { addDays, daysBetween, localDate } from "@/lib/dates";
import { getMaterials, getPrepProgress } from "@/server/prepare";
import { getClassSchedule, getSubjects, prepareHref } from "@/server/schedule";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("prepare") };
}

export default async function PreparePage({ searchParams }: { searchParams: Promise<{ assessment?: string; subject?: string }> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  if (sp.assessment && /^[0-9a-f-]{36}$/i.test(sp.assessment)) {
    const { redirect } = await import("next/navigation");
    redirect(`/prepare/${sp.assessment}`);
  }
  const [t, format, locale] = await Promise.all([getTranslations("prepare"), getFormatter(), getLocale()]);
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const today = localDate(new Date(), tz);
  const classId = viewer.profile.classId;
  const subjectFilter = sp.subject && /^[0-9a-f-]{36}$/i.test(sp.subject) ? sp.subject : undefined;
  const [schedule, progress, materials, subjects] = await Promise.all([
    classId ? getClassSchedule(viewer.user.id, classId, locale, { from: today, to: addDays(today, 60) }) : null,
    getPrepProgress(viewer.user.id),
    getMaterials(viewer.user.id, locale, subjectFilter),
    getSubjects(viewer.user.id, locale),
  ]);
  const upcoming = schedule?.assessments ?? [];
  const canClass = viewer.roles.some((r) => (r.role === "class_editor" && r.classId === classId) || (r.role === "school_admin" && r.schoolId === viewer.profile.schoolId) || r.role === "platform_admin");
  const fmt = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { day: "numeric", month: "long", weekday: "short", timeZone: "UTC" });

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <section className="mb-8">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-text"><CalendarClock className="size-5 text-accent-ink" aria-hidden />{t("upcoming")}</h2>
        {upcoming.length === 0 ? (
          <Card><EmptyState icon={<GraduationCap className="size-6" aria-hidden />} title={t("noUpcoming")} description={t("noUpcomingDescription")} /></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((a) => {
              const days = daysBetween(today, a.date);
              const p = (a.classAssessmentId ? progress.get(a.classAssessmentId) : undefined);
              return (
                <Link key={a.id} href={prepareHref(a)} className="flex flex-col gap-2 rounded-card border border-border bg-surface p-5 shadow-card hover:border-accent">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={a.kind === "soch" ? "warning" : "neutral"}>{t(`kinds.${a.kind}`)}</Badge>
                    <span className="text-xs font-semibold text-muted">{days === 0 ? t("today") : t("inDays", { days })}</span>
                  </div>
                  <p className="font-bold text-text">{a.subject}</p>
                  {a.title && <p className="text-sm text-muted">{a.title}</p>}
                  <p className="text-xs text-muted">{fmt(a.date)}</p>
                  {p && p.total > 0 && (
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={t("progress", { done: p.done, total: p.total })}>
                      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round((p.done / p.total) * 100)}%` }} />
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-text"><BookOpen className="size-5 text-accent-ink" aria-hidden />{t("materials.title")}</h2>
          <form action="/prepare" className="flex max-w-full min-w-0 gap-2">
            <select name="subject" defaultValue={subjectFilter ?? ""} aria-label={t("materials.fields.subject")} className="h-10 min-w-0 flex-1 rounded-control border border-border bg-surface px-3 text-sm">
              <option value="">{t("materials.allSubjects")}</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button className="h-10 shrink-0 rounded-control bg-accent-soft px-3 text-sm font-semibold text-accent-ink">{t("materials.filter")}</button>
          </form>
        </div>
        <div className="mb-4"><MaterialForm subjects={subjects} defaultSubjectId={subjectFilter} canClass={canClass} /></div>
        <MaterialList materials={materials} t={t} emptyTitle={t("materials.empty")} />
      </section>
    </>
  );
}
