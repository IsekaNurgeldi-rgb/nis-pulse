import { BookOpen, CalendarClock, GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { UpcomingAssessments } from "@/features/mentor/upcoming-assessments";
import { academicYearStart } from "@/lib/academic-year";
import { getCalendar } from "@/server/calendar";
import { getUpcomingItems } from "@/server/upcoming";
import { MaterialList } from "@/features/prepare/material-list";
import { MaterialForm } from "@/features/prepare/prepare-ui";
import { localDate } from "@/lib/dates";
import { getMaterials } from "@/server/prepare";
import { getSubjects } from "@/server/schedule";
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
  const [t, locale] = await Promise.all([getTranslations("prepare"), getLocale()]);
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const today = localDate(new Date(), tz);
  const classId = viewer.profile.classId;
  const subjectFilter = sp.subject && /^[0-9a-f-]{36}$/i.test(sp.subject) ? sp.subject : undefined;
  const now = new Date();
  const [items, calendar, materials, subjects] = await Promise.all([
    getUpcomingItems(viewer.user.id, classId, locale, today),
    getCalendar(viewer.user.id, viewer.profile.schoolId, academicYearStart(now, tz)),
    getMaterials(viewer.user.id, locale, subjectFilter),
    getSubjects(viewer.user.id, locale),
  ]);
  const canClass = viewer.roles.some((r) => (r.role === "class_editor" && r.classId === classId) || (r.role === "school_admin" && r.schoolId === viewer.profile.schoolId) || r.role === "platform_admin");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <section className="mb-8">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-text"><CalendarClock className="size-5 text-accent-ink" aria-hidden />{t("upcoming")}</h2>
        {items.length === 0 ? (
          <Card><EmptyState icon={<GraduationCap className="size-6" aria-hidden />} title={t("noUpcoming")} description={t("noUpcomingDescription")} action={<Link href="/schedule?edit=1" className="inline-flex h-10 items-center gap-1.5 rounded-control bg-accent px-4 text-sm font-semibold text-on-accent">{t("addOwn")}</Link>} /></Card>
        ) : (
          <Card><UpcomingAssessments items={items} calendar={calendar} timeZone={tz} serverNow={now.getTime()} limit={30} /></Card>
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
