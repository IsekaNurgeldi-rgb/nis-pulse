import { ArrowLeft, CalendarRange } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Alert, Badge, Card, CardHeader } from "@/components/ui/card";
import { CalendarSettingsForm, PeriodEditor } from "@/features/calendar/calendar-admin";
import { academicYearStart, formatAcademicYear } from "@/lib/academic-year";
import { listCalendars } from "@/server/calendar";
import { getSchoolDirectory } from "@/server/reference";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("calendarAdmin");
  return { title: t("title") };
}

export default async function CalendarAdminPage({ searchParams }: { searchParams: Promise<{ year?: string; school?: string }> }) {
  const viewer = await requireViewer();
  if (!viewer.isAnyAdmin) redirect("/home");
  const sp = await searchParams;
  const [t, locale] = await Promise.all([getTranslations("calendarAdmin"), getLocale()]);
  const current = academicYearStart(new Date(), viewer.profile.cityTimezone ?? "Asia/Almaty");
  const year = Number(sp.year) >= 2024 && Number(sp.year) <= current + 2 ? Number(sp.year) : current;
  const directory = await getSchoolDirectory(locale);
  const mySchools = viewer.isPlatformAdmin ? directory.schools : directory.schools.filter((s) => viewer.roles.some((r) => r.role === "school_admin" && r.schoolId === s.id));
  const schoolId = sp.school && mySchools.some((s) => s.id === sp.school) ? sp.school : viewer.isPlatformAdmin ? null : (mySchools[0]?.id ?? null);
  if (!viewer.isPlatformAdmin && !schoolId) redirect("/admin");
  const calendars = await listCalendars(viewer.user.id, year);
  const cal = calendars.find((c) => c.schoolId === schoolId) ?? null;
  const fallback = schoolId && !cal ? calendars.find((c) => c.schoolId === null) : null;

  return (
    <>
      <Link href="/admin" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t("back")}</Link>
      <PageHeader title={t("title")} description={t("description")} />
      <form className="mb-5 flex flex-wrap gap-2" action="/admin/calendar">
        <select name="year" defaultValue={year} aria-label={t("year")} className="h-10 rounded-control border border-border bg-surface px-3 text-sm">
          {[current - 1, current, current + 1].map((y) => <option key={y} value={y}>{formatAcademicYear(y)}</option>)}
        </select>
        <select name="school" defaultValue={schoolId ?? ""} aria-label={t("scope")} className="h-10 max-w-full min-w-0 rounded-control border border-border bg-surface px-3 text-sm">
          {viewer.isPlatformAdmin && <option value="">{t("allSchools")}</option>}
          {mySchools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="h-10 rounded-control bg-accent-soft px-3 text-sm font-semibold text-accent-ink">{t("show")}</button>
      </form>
      <Alert tone="warning" className="mb-5">{t("noInvent")}</Alert>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><CalendarRange className="size-5 text-accent-ink" aria-hidden />{schoolId ? mySchools.find((s) => s.id === schoolId)?.name : t("allSchools")} · {formatAcademicYear(year)}</span>}
            description={cal ? <Badge tone={cal.status === "confirmed" ? "accent" : "warning"}>{t(`statuses.${cal.status}`)}</Badge> : fallback ? t("usesDefault") : t("none")}
          />
          <CalendarSettingsForm schoolId={schoolId} academicYear={year} calendar={cal} />
        </Card>
        {cal && (
          <Card>
            <CardHeader title={t("periods")} description={t("periodsDescription")} />
            <PeriodEditor calendarId={cal.id} periods={cal.periods} />
          </Card>
        )}
      </div>
    </>
  );
}
