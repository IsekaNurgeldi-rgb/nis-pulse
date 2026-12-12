import { and, eq, isNull } from "drizzle-orm";
import { ArrowLeft, BookOpen, ClipboardCheck, ListChecks, PlayCircle, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Alert, Badge, Card } from "@/components/ui/card";
import { withUser } from "@/db";
import { consents } from "@/db/schema";
import { MaterialList } from "@/features/prepare/material-list";
import { ExternalLinkIcon, MaterialForm, PracticeStarter, TopicList } from "@/features/prepare/prepare-ui";
import { daysBetween, localDate } from "@/lib/dates";
import { aiConfigured } from "@/server/ai/agent";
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
  const days = daysBetween(localDate(new Date(), tz), a.date);
  const [state, materials, subjects, consent] = await Promise.all([
    getPrepState(viewer.user.id, a.id),
    getMaterials(viewer.user.id, locale, a.subjectId),
    getSubjects(viewer.user.id, locale),
    withUser(viewer.user.id, (tx) => tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, viewer.user.id), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt)))),
  ]);
  const query = [a.subject, a.title, viewer.profile.classGrade ? `${viewer.profile.classGrade} класс` : null].filter(Boolean).join(" ");
  const videos = videosConfigured() ? await searchVideos(query, locale) : null;
  const done = state.topics.filter((x) => x.done).length;
  const canClass = viewer.roles.some((r) => (r.role === "class_editor" && r.classId === viewer.profile.classId) || r.role === "platform_admin" || (r.role === "school_admin" && r.schoolId === viewer.profile.schoolId));
  const aiReady = aiConfigured() && consent.length > 0;

  return (
    <>
      <Link href="/prepare" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t("back")}</Link>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2"><Badge tone={a.kind === "soch" ? "warning" : "neutral"}>{t(`kinds.${a.kind}`)}</Badge>{a.quarter && <Badge>{t("quarter", { n: a.quarter })}</Badge>}</div>
          <h1 className="text-3xl font-extrabold text-text">{a.subject}</h1>
          {a.title && <p className="mt-1 text-muted">{a.title}</p>}
        </div>
        <div className="rounded-card border border-border bg-surface px-5 py-3 text-right">
          <p className="text-2xl font-extrabold text-accent-ink">{days < 0 ? t("passed") : days === 0 ? t("today") : t("inDays", { days })}</p>
          <p className="text-xs text-muted">{format.dateTime(new Date(`${a.date}T12:00:00Z`), { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" })}{a.startsAt ? `, ${a.startsAt.slice(0, 5)}` : ""}</p>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 font-bold text-text"><ListChecks className="size-5 text-accent-ink" aria-hidden />{t("topics.title")}{state.topics.length > 0 && <span className="text-sm font-normal text-muted">{t("progress", { done, total: state.topics.length })}</span>}</h2>
          <p className="text-xs text-muted">{t("topics.description")}</p>
          <TopicList assessmentId={a.id} topics={state.topics} />
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 font-bold text-text"><Sparkles className="size-5 text-accent-ink" aria-hidden />{t("practice.title")}</h2>
          {!aiConfigured() ? <Alert tone="warning">{t("practice.notConfigured")}</Alert> : consent.length === 0 ? <Alert tone="warning">{t("practice.noConsent")} <Link href="/profile" className="underline">{t("practice.toProfile")}</Link></Alert> : <p className="text-xs text-muted">{t("practice.aiNote")}</p>}
          <PracticeStarter assessmentId={a.id} disabled={!aiReady} />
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
