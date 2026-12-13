import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Alert, Card } from "@/components/ui/card";
import { PracticeRunner } from "@/features/prepare/prepare-ui";
import { gradeAnswers } from "@/lib/practice/grade";
import { getAttempt } from "@/server/prepare";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("prepare") };
}

export default async function PracticePage({ params }: { params: Promise<{ attemptId: string }> }) {
  const viewer = await requireViewer();
  const { attemptId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(attemptId)) notFound();
  const [t, attempt] = await Promise.all([getTranslations("prepare"), getAttempt(viewer.user.id, attemptId)]);
  if (!attempt) notFound();
  const finished = Boolean(attempt.finishedAt);
  const graded = finished ? gradeAnswers(attempt.questions, attempt.answers ?? []) : null;

  return (
    <>
      {attempt.assessmentId && <Link href={`/prepare/${attempt.assessmentId}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t("backToPrep")}</Link>}
      <h1 className="mb-1 text-3xl font-extrabold text-text">{t(`practice.modes.${attempt.mode}`)}</h1>
      <p className="mb-5 text-sm text-muted">{t("practice.aiGenerated")}</p>
      {graded && (
        <Card className="mb-5 flex flex-col gap-2">
          <p className="text-2xl font-extrabold text-text">{graded.gradable ? t("practice.score", { correct: graded.correct, total: graded.gradable }) : t("practice.done")}</p>
          {graded.gradable < attempt.questions.length && <p className="text-sm text-muted">{t("practice.openNote")}</p>}
          {graded.weakTopics.length > 0 ? <Alert tone="warning">{t("practice.weak", { list: graded.weakTopics.join(", ") })}</Alert> : graded.gradable > 0 && <Alert tone="accent">{t("practice.allGood")}</Alert>}
          <p className="text-xs text-muted">{t("practice.estimateNote")}</p>
        </Card>
      )}
      <PracticeRunner attemptId={attempt.id} questions={attempt.questions} answers={attempt.answers} finished={finished} />
    </>
  );
}
