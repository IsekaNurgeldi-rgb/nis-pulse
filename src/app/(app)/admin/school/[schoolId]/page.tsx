import { ArrowLeft, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import {
  AddAssessmentForm,
  AddLessonForm,
  AddSourceForm,
  ClassStatusButton,
  IssueActions,
  RemoveItemButton,
  SourceActions,
} from "@/features/school-admin/school-admin-ui";
import { translateDynamic } from "@/i18n/dynamic";
import { hhmm } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getSchoolAdminData } from "@/server/school-admin";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("schoolAdmin");
  return { title: t("title") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function SchoolAdminPage({ params, searchParams }: { params: Promise<{ schoolId: string }>; searchParams: Promise<{ class?: string }> }) {
  const viewer = await requireViewer();
  const [{ schoolId }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(schoolId)) notFound();
  const [t, ts, format, locale] = await Promise.all([getTranslations("schoolAdmin"), getTranslations("schedule"), getFormatter(), getLocale()]);
  const data = await getSchoolAdminData(viewer.user.id, schoolId, locale, sp.class && UUID.test(sp.class) ? sp.class : null);
  if (!data) notFound();
  const days = ts("weekdaysShort").split(",");
  const statusTone = (s: string | null) => (s === "success" || s === "unchanged" ? "accent" : s === "needs_review" ? "warning" : "neutral");
  const selected = data.classes.find((c) => c.id === data.selectedClass);

  return (
    <>
      <Link href="/admin" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <PageHeader title={data.school.name} description={t("subtitle")} />
      <div className="flex flex-col gap-4 md:gap-5">
        <Card>
          <CardHeader
            title={t("sourcesTitle")}
            description={t("sourcesDescription")}
            action={
              <div className="hidden gap-3 text-sm sm:flex">
                <a href="/templates/lessons.csv" download className="inline-flex items-center gap-1 font-semibold text-accent-ink hover:underline">
                  <Download className="size-3.5" aria-hidden />
                  {t("templateLessons")}
                </a>
                <a href="/templates/assessments.csv" download className="inline-flex items-center gap-1 font-semibold text-accent-ink hover:underline">
                  <Download className="size-3.5" aria-hidden />
                  {t("templateAssessments")}
                </a>
              </div>
            }
          />
          {data.sources.length === 0 ? (
            <p className="mb-5 text-sm text-muted">{t("noSources")}</p>
          ) : (
            <ul className="mb-6 flex flex-col divide-y divide-border">
              {data.sources.map((s) => (
                <li key={s.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-text">
                      {s.title}
                      <Badge>{t(`kinds.${s.kind}`)}</Badge>
                      <Badge>{s.format === "google_sheets" ? "Google Sheets" : "CSV"}</Badge>
                    </p>
                    {s.url && <p className="mt-1 truncate text-sm text-muted">{s.url}</p>}
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                      {s.lastSyncedAt ? t("lastSync", { time: format.dateTime(s.lastSyncedAt, { dateStyle: "short", timeStyle: "short" }) }) : t("neverSynced")}
                      {s.lastStatus && <Badge tone={statusTone(s.lastStatus)}>{translateDynamic(t, `importStatus.${s.lastStatus}`, "importStatus.failed")}</Badge>}
                    </p>
                  </div>
                  <SourceActions sourceId={s.id} schoolId={schoolId} hasUrl={Boolean(s.url)} />
                </li>
              ))}
            </ul>
          )}
          <AddSourceForm schoolId={schoolId} />
          <p className="mt-4 text-xs text-muted">{t("formatsNote")}</p>
        </Card>

        <Card>
          <CardHeader title={t("issuesTitle", { count: data.issues.length })} description={t("issuesDescription")} />
          {data.issues.length === 0 ? (
            <EmptyState title={t("noIssues")} />
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {data.issues.map((i) => (
                <li key={i.id} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text">
                      {t("row", { n: i.rowNumber })} · {translateDynamic(t, `reasons.${i.reason}`, "reasons.generic")}
                    </p>
                    <p className="truncate font-mono text-xs text-muted">{Object.values(i.raw).join(" | ")}</p>
                  </div>
                  <IssueActions issueId={i.id} schoolId={schoolId} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title={t("runsTitle")} />
          {data.runs.length === 0 ? (
            <EmptyState title={t("noRuns")} />
          ) : (
            <ul className="flex flex-col divide-y divide-border text-sm">
              {data.runs.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                  <span className="text-muted tabular-nums">{format.dateTime(r.createdAt, { dateStyle: "short", timeStyle: "short" })}</span>
                  <span className="font-semibold text-text">{r.sourceTitle}</span>
                  <Badge tone={statusTone(r.status)}>{translateDynamic(t, `importStatus.${r.status}`, "importStatus.failed")}</Badge>
                  <span className="text-muted">{t("importCounts", { published: r.rowsPublished, review: r.rowsReview })}</span>
                  {r.error && <span className="text-danger">{translateDynamic(t, `importErrors.${r.error.replace(/:.*/, "")}`, "importErrors.generic")}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title={t("classesTitle")} description={t("classesDescription")} />
          {data.classes.length === 0 ? (
            <EmptyState title={t("noClasses")} />
          ) : (
            <div className="flex flex-wrap gap-2">
              {data.classes.map((c) => (
                <Link
                  key={c.id}
                  href={`/admin/school/${schoolId}?class=${c.id}`}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-field border px-3 py-2 text-sm font-bold",
                    c.id === data.selectedClass ? "border-accent bg-accent-soft text-accent-ink" : "border-border bg-surface text-text hover:border-border-strong",
                    c.status === "archived" && "opacity-50",
                  )}
                >
                  {c.grade}
                  {c.letter}
                  {c.status === "unverified" && <span className="size-2 rounded-full bg-warning" title={t("unverified")} />}
                </Link>
              ))}
            </div>
          )}
        </Card>

        {selected && (
          <Card>
            <CardHeader
              title={t("classSchedule", { label: `${selected.grade}${selected.letter}` })}
              description={translateDynamic(t, `classStatus.${selected.status}`, "classStatus.verified")}
              action={
                <div className="flex gap-2">
                  {selected.status !== "verified" && (
                    <ClassStatusButton classId={selected.id} schoolId={schoolId} status="verified">
                      {t("verify")}
                    </ClassStatusButton>
                  )}
                  {selected.status !== "archived" && (
                    <ClassStatusButton classId={selected.id} schoolId={schoolId} status="archived">
                      {t("archive")}
                    </ClassStatusButton>
                  )}
                </div>
              }
            />
            <h3 className="mb-2 text-sm font-bold text-text">{t("lessonsTitle")}</h3>
            {data.lessons.length === 0 ? (
              <p className="mb-3 text-sm text-muted">{t("noLessons")}</p>
            ) : (
              <ul className="mb-3 grid gap-1 text-sm md:grid-cols-2">
                {data.lessons.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-1.5">
                    <span className="min-w-0 truncate">
                      <span className="font-semibold">{days[l.weekday - 1]}</span> · {l.period} · {hhmm(l.startsAt)}–{hhmm(l.endsAt)} · {l.subject}
                      {l.room ? ` · ${l.room}` : ""}
                      {!l.sourceId && <span className="text-muted"> · {t("manual")}</span>}
                    </span>
                    <RemoveItemButton schoolId={schoolId} kind="lesson" id={l.id} />
                  </li>
                ))}
              </ul>
            )}
            <AddLessonForm schoolId={schoolId} classId={selected.id} subjects={data.subjects} />
            <h3 className="mt-6 mb-2 text-sm font-bold text-text">{t("assessmentsTitle")}</h3>
            {data.assessments.length === 0 ? (
              <p className="mb-3 text-sm text-muted">{t("noAssessments")}</p>
            ) : (
              <ul className="mb-3 grid gap-1 text-sm md:grid-cols-2">
                {data.assessments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-1.5">
                    <span className="min-w-0 truncate">
                      <span className="font-semibold">{ts(`kinds.${a.kind}`)}</span> · {a.date} · {a.subject}
                      {a.title ? ` · ${a.title}` : ""}
                    </span>
                    <RemoveItemButton schoolId={schoolId} kind="assessment" id={a.id} />
                  </li>
                ))}
              </ul>
            )}
            <AddAssessmentForm schoolId={schoolId} classId={selected.id} subjects={data.subjects} />
          </Card>
        )}
      </div>
    </>
  );
}
