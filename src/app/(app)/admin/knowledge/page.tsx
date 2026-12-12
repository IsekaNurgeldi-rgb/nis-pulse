import { count, desc, eq } from "drizzle-orm";
import { ArrowLeft, Library } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Alert, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { withUser } from "@/db";
import { kbChunks, kbSources } from "@/db/schema";
import { ChunkForm, DeleteSourceButton, SourceForm } from "@/features/knowledge/knowledge-forms";
import { getSubjects } from "@/server/schedule";
import { requirePlatformAdmin } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("knowledgeAdmin");
  return { title: t("title") };
}

export default async function KnowledgeAdminPage() {
  const viewer = await requirePlatformAdmin();
  const [t, locale] = await Promise.all([getTranslations("knowledgeAdmin"), getLocale()]);
  const [sources, subjects] = await Promise.all([
    withUser(viewer.user.id, (tx) => tx.select({ s: kbSources, n: count(kbChunks.id) }).from(kbSources).leftJoin(kbChunks, eq(kbChunks.sourceId, kbSources.id)).groupBy(kbSources.id).orderBy(desc(kbSources.createdAt))),
    getSubjects(viewer.user.id, locale),
  ]);
  return (
    <>
      <Link href="/admin" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t("back")}</Link>
      <PageHeader title={t("title")} description={t("description")} />
      <Alert tone="warning" className="mb-5">{t("rules")}</Alert>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title={t("sources")} />
          {sources.length === 0 ? <EmptyState icon={<Library className="size-6" aria-hidden />} title={t("empty")} description={t("emptyDescription")} /> : (
            <ul className="flex flex-col divide-y divide-border">
              {sources.map(({ s, n }) => (
                <li key={s.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-text">{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{s.title}</a> : s.title}</p>
                    <p className="text-xs text-muted">{[s.publisher, s.license, t("chunks", { n })].filter(Boolean).join(" · ")}</p>
                  </div>
                  <DeleteSourceButton id={s.id} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card><CardHeader title={t("addSource")} /><SourceForm /></Card>
        <Card><CardHeader title={t("addChunks")} description={t("addChunksDescription")} /><ChunkForm sources={sources.map(({ s }) => ({ id: s.id, title: s.title }))} subjects={subjects} /></Card>
      </div>
    </>
  );
}
