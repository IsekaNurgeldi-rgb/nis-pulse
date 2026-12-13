import { and, eq, isNull } from "drizzle-orm";
import { ArrowLeft, BookOpen, BrainCircuit, ClipboardCheck, ListChecks, PlayCircle, Route, Sparkles, Sprout } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card } from "@/components/ui/card";
import { CountdownChip } from "@/features/mentor/countdown-chip";
import { PlanView, StartPrepButton } from "@/features/mentor/plan-view";
import { academicYearStart } from "@/lib/academic-year";
import { schoolWeekOf } from "@/lib/academic-calendar";
import { masteryLevel } from "@/lib/mentor/mastery";
import { topicKey } from "@/lib/mentor/mastery";
import { getCalendar } from "@/server/calendar";
import { searchKnowledge } from "@/server/knowledge";
import { getMastery, getMentorSettings, getPlan } from "@/server/mentor";
import { withUser } from "@/db";
import { consents } from "@/db/schema";
import { MaterialList } from "@/features/prepare/material-list";
import { ExternalLinkIcon, MaterialForm, PracticeStarter, TopicList } from "@/features/prepare/prepare-ui";
import { daysBetween, localDate } from "@/lib/dates";
import { aiConfigured, anthropicConfigured } from "@/server/ai/agent";
import { getAssessment, getMaterials, getPrepState } from "@/server/prepare";
import { getSubjects } from "@/server/schedule";
import { requireViewer } from "@/server/session";
import { searchVideos, videosConfigured, youtubeSearchUrl } from "@/server/videos";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("prepare") };
}

export default async function PrepareDetail({ params }: { params: Promise<{ assessmentId: string }> }) {
  const viewer = await requireViewer();
  const { assessmentId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(assessmentId)) notFound();
  const [t, format, locale] = await Promise.all([getTranslations("prepare"), getFormatter(), getLocale()]);
  const a = await getAssessment(viewer.user.id, assessmentId, locale);
  if (!a) notFound();
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const now = new Date();
  const today = localDate(now, tz);
  const days = daysBetween(today, a.date);
  const grade = viewer.profile.classGrade ?? null;
  const [state, materials, subjects, consent, plan, settings, calendar, mastery, kb] = await Promise.all([
    getPrepState(viewer.user.id, a),
    getMaterials(viewer.user.id, locale, a.subjectId),
    getSubjects(viewer.user.id, locale),
    withUser(viewer.user.id, (tx) => tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, viewer.user.id), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt)))),
    getPlan(viewer.user.id, a, { today, grade }),
    getMentorSettings(viewer.user.id),
    getCalendar(viewer.user.id, viewer.profile.schoolId, academicYearStart(now, tz)),
    getMastery(viewer.user.id, locale, a.subjectId),
    searchKnowledge(viewer.user.id, { query: [a.title, a.subject].filter(Boolean).join(" "), subjectId: a.subjectId, grade, quarter: a.quarter, limit: 5 }),
  ]);
  const tm = await getTranslations("mentor");
  const week = calendar ? schoolWeekOf(calendar, a.date) : null;
  const planItems = plan?.items ?? [];
  const nextItem = planItems.find((i) => i.status === "planned" && i.day >= today && i.format !== "rest") ?? null;
  const masteryByTopic = new Map(mastery.map((m) => [topicKey(m.topic), m]));
  const topicStates = state.topics.map((tp) => ({ title: tp.title, done: tp.done, level: tp.weak && !tp.done ? "needs_review" : masteryLevel(masteryByTopic.get(topicKey(tp.title))?.score ?? null) }));
  const focusTopic = state.topics.find((x) => !x.done)?.title ?? a.title ?? "";
  const kindMode = a.kind === "soch" ? "prep_soch" : "prep_sor";
  const query = [a.subject, a.title, viewer.profile.classGrade ? `${viewer.profile.classGrade} класс` : null].filter(Boolean).join(" ");
  const videos = videosConfigured() ? await searchVideos(query, locale) : null;
  const done = state.topics.filter((x) => x.done).length;
  const canClass = viewer.roles.some((r) => (r.role === "class_editor" && r.classId === viewer.profile.classId) || r.role === "platform_admin" || (r.role === "school_admin" && r.schoolId === viewer.profile.schoolId));
  const aiOn = await aiConfigured();
  const aiReady = anthropicConfigured() && consent.length > 0;

  return (
    <>
      <Link href="/prepare" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t("back")}</Link>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2"><Badge tone={a.kind === "soch" ? "warning" : "neutral"}>{t(`kinds.${a.kind}`)}</Badge>{a.quarter && <Badge>{t("quarter", { n: a.quarter })}</Badge>}</div>
          <h1 className="text-3xl font-extrabold text-text">{a.subject}</h1>
          {a.title && <p className="mt-1 text-muted">{a.title}</p>}
        </div>
        <div className="flex flex-col items-end gap-1.5 rounded-card border border-border bg-surface px-5 py-3 text-right">
          <CountdownChip date={a.date} startsAt={a.startsAt} timeZone={tz} serverNow={now.getTime()} className="px-3 py-1.5 text-sm" />
          <p className="text-xs text-muted">{format.dateTime(new Date(`${a.date}T12:00:00Z`), { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" })}{a.startsAt ? `, ${a.startsAt.slice(0, 5)}` : ` · ${tm("noTime")}`}</p>
          {week && <p className="text-xs text-muted">{tm("week", { n: week })}</p>}
        </div>
      </header>

      {days >= 0 && (
        <div className="mb-5 flex flex-wrap gap-2">
          <StartPrepButton assessmentId={assessmentId} nextItemId={nextItem?.id ?? null} canPlan={state.topics.length > 0 || Boolean(a.title)} />
          <Button asChild variant="secondary"><Link href={`/focus?subject=${a.subjectId}&topic=${encodeURIComponent(focusTopic.slice(0, 200))}`}><Sprout className="size-4" aria-hidden />{tm("openFocus")}</Link></Button>
        </div>
      )}

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card id="plan" className="flex scroll-mt-24 flex-col gap-3 lg:col-span-2">
          <h2 className="flex items-center gap-2 font-bold text-text"><Route className="size-5 text-accent-ink" aria-hidden />{tm("planTitle")}</h2>
          <PlanView assessmentId={assessmentId} items={planItems} today={today} assessmentDate={a.date} defaultMinutes={plan?.plan.dailyMinutes ?? settings.minutes} hasTopics={state.topics.length > 0 || Boolean(a.title)} moved={plan?.moved ?? false} />
        </Card>

        <Card className="flex flex-col gap-3 lg:col-span-2">
          <h2 className="flex items-center gap-2 font-bold text-text"><BrainCircuit className="size-5 text-accent-ink" aria-hidden />{tm("adviceTitle")}</h2>
          {topicStates.length === 0 ? (
            <p className="text-sm text-muted">{tm("adviceNoTopics")}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {topicStates.map((x) => (
                <li key={x.title} className="flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1 text-xs">
                  <span className="font-semibold text-text">{x.title}</span>
                  <span className={x.level === "needs_review" ? "text-orange" : x.level === "confident" ? "text-accent-ink" : "text-muted"}>{x.done ? tm("levels.done") : tm(`levels.${x.level}`)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted">{topicStates.some((x) => x.level === "unknown") ? tm("adviceDiagnostic") : topicStates.some((x) => x.level === "needs_review") ? tm("adviceReview") : topicStates.length ? tm("adviceGood") : ""}</p>
          {kb.length > 0 ? (
            <div>
              <p className="mb-1 text-xs font-semibold text-muted">{tm("fromKnowledge")}</p>
              <ul className="flex flex-col gap-1 text-sm">
                {kb.map((k) => <li key={k.id}><span className="font-semibold text-text">{k.title}</span>{k.objective ? <span className="text-muted"> · {k.objective}</span> : null}<span className="text-xs text-muted"> — {k.source.url ? <a href={k.source.url} target="_blank" rel="noopener noreferrer" className="underline">{k.source.title}</a> : k.source.title}</span></li>)}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-muted">{tm("noKnowledge")}</p>
          )}
          {!aiOn || consent.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {([kindMode, "explain", "check", "mistakes"] as const).map((m) => <Link key={m} href={`/ai?mode=${m}`} className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-text hover:border-accent hover:bg-accent-soft">{tm(`modeLinks.${m}`)}</Link>)}
            </div>
          ) : (
            <p className="text-xs text-muted">{tm("aiNoConsent")}</p>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 font-bold text-text"><ListChecks className="size-5 text-accent-ink" aria-hidden />{t("topics.title")}{state.topics.length > 0 && <span className="text-sm font-normal text-muted">{t("progress", { done, total: state.topics.length })}</span>}</h2>
          <p className="text-xs text-muted">{t("topics.description")}</p>
          <TopicList assessmentId={assessmentId} topics={state.topics} />
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 font-bold text-text"><Sparkles className="size-5 text-accent-ink" aria-hidden />{t("practice.title")}</h2>
          {!anthropicConfigured() ? (
            <>
              <p className="text-sm text-muted">{t("practice.localMode")}</p>
              <Button asChild variant="secondary" className="self-start"><Link href={`/ai?mode=check`}>{t("practice.askHelper")}</Link></Button>
            </>
          ) : (
            <>
              {consent.length === 0 ? <Alert tone="warning">{t("practice.noConsent")} <Link href="/profile" className="underline">{t("practice.toProfile")}</Link></Alert> : <p className="text-xs text-muted">{t("practice.aiNote")}</p>}
          <PracticeStarter assessmentId={assessmentId} disabled={!aiReady} />
            </>
          )}
          {state.attempts.length > 0 && (
            <div className="mt-2">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-text"><ClipboardCheck className="size-4" aria-hidden />{t("practice.history")}</p>
              <ul className="flex flex-col divide-y divide-border text-sm">
                {state.attempts.map((x) => (
                  <li key={x.id}><Link href={`/prepare/practice/${x.id}`} className="flex items-center justify-between py-2 hover:text-accent-ink">
                    <span>{t(`practice.modes.${x.mode}`)} · {format.dateTime(x.createdAt, { day: "numeric", month: "short" })}</span>
                    <span className="font-semibold">{x.finishedAt ? (x.gradable ? `${x.correct}/${x.gradable}` : t("practice.done")) : t("practice.continue")}</span>
                  </Link></li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card className="flex flex-col gap-3 lg:col-span-2">
          <h2 className="flex items-center gap-2 font-bold text-text"><PlayCircle className="size-5 text-accent-ink" aria-hidden />{t("videos.title")}</h2>
          {videos && videos.length > 0 ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {videos.map((v) => <li key={v.id}><a href={v.url} target="_blank" rel="noopener noreferrer" className="flex flex-col rounded-control border border-border p-3 hover:border-accent"><span className="text-sm font-semibold text-text">{v.title}</span><span className="text-xs text-muted">{v.channel} · YouTube</span></a></li>)}
            </ul>
          ) : (
            <p className="text-sm text-muted">{videos ? t("videos.none") : t("videos.notConfigured")}</p>
          )}
          <a href={youtubeSearchUrl(query)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 self-start text-sm font-semibold text-accent-ink">{t("videos.search", { query })}<ExternalLinkIcon /></a>
        </Card>

        <section className="flex flex-col gap-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-bold text-text"><BookOpen className="size-5 text-accent-ink" aria-hidden />{t("materials.forSubject", { subject: a.subject })}</h2>
            <MaterialForm subjects={subjects} defaultSubjectId={a.subjectId} canClass={canClass} defaultTopic={a.title ?? undefined} />
          </div>
          <MaterialList materials={materials} t={t} emptyTitle={t("materials.emptySubject")} />
        </section>
      </div>
    </>
  );
}
