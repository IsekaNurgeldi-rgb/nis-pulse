import { GraduationCap, PauseCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { and, eq, isNull } from "drizzle-orm";
import { withUser } from "@/db";
import { consents, subjects as subjectsTable } from "@/db/schema";
import { GradeImport } from "@/features/grades/grade-import";
import { NisConnectLazy } from "@/features/grades/nis-connect-lazy";
import { CONNECT_PROVIDER_IDS, providerAvailability } from "@/lib/connect/providers";
import { getConnectSettings, listSchoolSources, realDataFlag } from "@/server/connect";
import { getSchoolDirectory } from "@/server/reference";
import { GradeEntryRow, QuickGradeEntry, SochCalculator } from "@/features/grades/grades-ui";
import { gradeVisionProvider } from "@/server/ai/grade-vision";
import { academicYearStart } from "@/lib/academic-year";
import { localDate } from "@/lib/dates";
import type { Mark } from "@/lib/grades/nis";
import { cn } from "@/lib/utils";
import { currentQuarter, getGrades } from "@/server/grades";
import { getClassSchedule, getSubjects } from "@/server/schedule";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("grades") };
}

const MARK_TONE: Record<Mark, string> = {
  5: "bg-accent text-on-accent",
  4: "bg-accent-soft text-accent-ink",
  3: "bg-warning-soft text-warning",
  2: "bg-danger-soft text-danger",
};

function MarkPill({ mark, label }: { mark: Mark | null | undefined; label: string }) {
  return (
    <span aria-label={label} className={cn("inline-flex size-10 items-center justify-center rounded-full text-lg font-extrabold", mark ? MARK_TONE[mark] : "bg-surface-2 text-muted")}>
      {mark ?? "–"}
    </span>
  );
}


async function hasAiConsent(userId: string) {
  const rows = await withUser(userId, (tx) =>
    tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, userId), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt))),
  );
  return rows.length > 0;
}

export default async function GradesPage({ searchParams }: { searchParams: Promise<{ q?: string; mode?: string }> }) {
  const viewer = await requireViewer();
  const [t, locale, sp] = await Promise.all([getTranslations("grades"), getLocale(), searchParams]);
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const year = academicYearStart(new Date(), tz);
  const view = sp.q === "year" ? "year" : (Math.min(4, Math.max(1, Number(sp.q) || currentQuarter(localDate(new Date(), tz)))) as 1 | 2 | 3 | 4);
  const today = localDate(new Date(), tz);
  const header = <PageHeader title={t("title")} description={t("description")} />;
  const connectMode = sp.mode === "connect";
  const modeSwitch = (
    <div className="mb-4">
    <nav aria-label={t("modes.label")} className="inline-flex gap-1 rounded-card border border-border bg-surface p-1" data-testid="grades-mode">
      {([["manual", "/grades", t("modes.manual")], ["connect", "/grades?mode=connect", t("modes.connect")]] as const).map(([key, href, label]) => {
        const active = (key === "connect") === connectMode;
        return (
          <Link key={key} href={href} aria-current={active ? "page" : undefined} className={cn("rounded-control px-4 py-2 text-sm font-semibold", active ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-text")}>
            {label}
          </Link>
        );
      })}
    </nav>
    </div>
  );

  if (connectMode) {
    // Mode B: only reference data and the student's own manual grades (for duplicate checks) are sent; nothing from NIS Connect is read from storage.
    const [settings, sources, directory, subjectList, refRows, grades] = await Promise.all([
      getConnectSettings(viewer.user.id),
      listSchoolSources(viewer.user.id).catch(() => []),
      getSchoolDirectory(locale),
      getSubjects(viewer.user.id, locale),
      withUser(viewer.user.id, (tx) => tx.select({ id: subjectsTable.id, code: subjectsTable.code, name: subjectsTable.name, aliases: subjectsTable.aliases }).from(subjectsTable)),
      getGrades(viewer.user.id, year, locale),
    ]);
    const aiConsent = await hasAiConsent(viewer.user.id);
    if (!settings.enabled) {
      return (
        <>
          {header}
          {modeSwitch}
          <Card>
            <EmptyState icon={<PauseCircle className="size-6" aria-hidden />} title={t("connect.state.disabled")} description={settings.pauseNote || t("connect.disabledNote")} />
          </Card>
        </>
      );
    }
    const real = realDataFlag();
    const availability = Object.fromEntries(CONNECT_PROVIDER_IDS.map((id) => [id, providerAvailability(id, settings, real)])) as Parameters<typeof NisConnectLazy>[0]["availability"];
    const bySchool = new Map(sources.map((s) => [s.schoolId, s]));
    return (
      <>
        {header}
        {modeSwitch}
        <NisConnectLazy
          refs={refRows.map((r) => ({ id: r.id, code: r.code, aliases: r.aliases, names: Object.values(r.name).filter(Boolean) as string[] }))}
          subjects={subjectList}
          availability={availability}
          schools={directory.schools.map((s) => ({ id: s.id, name: s.name, source: bySchool.get(s.id)?.source ?? "none", status: bySchool.get(s.id)?.status ?? "not_verified" }))}
          mySchoolId={viewer.profile.schoolId ?? null}
          manual={grades.flatMap((g) => ([1, 2, 3, 4] as const).flatMap((q) => g.quarters[q].entries.map((e) => ({ subjectId: g.subjectId, quarter: q, kind: e.kind, score: e.score, maxScore: e.maxScore, date: e.date }))))}
          defaultQuarter={view === "year" ? currentQuarter(today) : view}
          ai={{ ready: gradeVisionProvider() !== null, consent: aiConsent }}
        />
      </>
    );
  }

  const [grades, subjects, schedule, consent] = await Promise.all([
    getGrades(viewer.user.id, year, locale),
    getSubjects(viewer.user.id, locale),
    getClassSchedule(viewer.user.id, viewer.profile.classId, locale, { from: today, to: today }),
    withUser(viewer.user.id, (tx) =>
      tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, viewer.user.id), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt))),
    ),
  ]);
  // Subjects the student actually has (grades first, then the weekly schedule) become one-tap chips.
  const mySubjectIds = [...new Set([...grades.map((g) => g.subjectId), ...schedule.lessons.map((l) => l.subjectId)])];

  const tabs: { key: string; label: string }[] = [...[1, 2, 3, 4].map((q) => ({ key: String(q), label: t("quarterShort", { n: q }) })), { key: "year", label: t("year") }];

  return (
    <>
      {header}
      {modeSwitch}
      <nav aria-label={t("periods")} className="mb-5 flex max-w-full gap-1 overflow-x-auto rounded-card border border-border bg-surface p-1 sm:inline-flex">
        {tabs.map((tab) => (
          <Link key={tab.key} href={`/grades?q=${tab.key}`} aria-current={String(view) === tab.key ? "page" : undefined}
            className={cn("shrink-0 rounded-control px-4 py-2 text-sm font-semibold", String(view) === tab.key ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-text")}>
            {tab.label}
          </Link>
        ))}
      </nav>

      {view !== "year" && (
        <div className="mb-5 flex flex-col gap-3">
          <QuickGradeEntry subjects={subjects} mySubjectIds={mySubjectIds} quarter={view} today={today} />
          <GradeImport subjects={subjects} quarter={view} aiReady={gradeVisionProvider() !== null} aiConsent={consent.length > 0} highlight={grades.length === 0} />
        </div>
      )}

      {grades.length === 0 ? (
        <Card>
          <EmptyState icon={<GraduationCap className="size-6" aria-hidden />} title={t("emptyTitle")} description={t("emptyDescription")} />
        </Card>
      ) : view === "year" ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-2 pr-3 font-semibold">{t("fields.subject")}</th>
                {[1, 2, 3, 4].map((q) => <th key={q} className="px-2 py-2 text-center font-semibold">{t("quarterShort", { n: q })}</th>)}
                <th className="px-2 py-2 text-center font-semibold">{t("year")}</th>
              </tr>
            </thead>
            <tbody>
              {grades.map((g) => (
                <tr key={g.subjectId} className="border-t border-border">
                  <td className="py-3 pr-3 font-semibold text-text">{g.name}</td>
                  {([1, 2, 3, 4] as const).map((q) => (
                    <td key={q} className="px-2 py-3 text-center">
                      {g.quarters[q].result ? <span className="font-bold">{g.quarters[q].result!.mark}</span> : <span className="text-muted">–</span>}
                      {g.quarters[q].result && <span className="block text-xs text-muted">{g.quarters[q].result!.percent}%</span>}
                    </td>
                  ))}
                  <td className="px-2 py-3 text-center"><MarkPill mark={g.year} label={t("yearMark")} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-xs text-muted">{t("yearNote")}</p>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {grades.map((g) => {
            const { entries, result } = g.quarters[view];
            return (
              <Card key={g.subjectId} className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-text">{g.name}</h2>
                    <p className="text-sm text-muted">
                      {result ? t("percent", { percent: result.percent }) : t("noEntries")}
                      {result?.sorOnly && entries.length > 0 && <> · {t("sorOnly")}</>}
                    </p>
                  </div>
                  <MarkPill mark={result?.mark} label={t("quarterMark")} />
                </div>
                {result && (
                  <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={t("percent", { percent: result.percent })}>
                    <div className="h-full rounded-full bg-accent" style={{ width: `${result.percent}%` }} />
                  </div>
                )}
                {entries.length > 0 && (
                  <ul className="flex flex-col divide-y divide-border">
                    {entries.map((e) => (
                      <GradeEntryRow key={e.id} entry={e} subjectId={g.subjectId} />
                    ))}
                  </ul>
                )}
                {!entries.some((e) => e.kind === "soch") && entries.some((e) => e.kind === "sor") && <SochCalculator subjectId={g.subjectId} entries={entries} target={g.target} />}
              </Card>
            );
          })}
        </div>
      )}
      <p className="mt-6 text-xs text-muted">{t("rulesNote")}</p>
    </>
  );
}
