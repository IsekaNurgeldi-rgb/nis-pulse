import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { MessageSquarePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Alert, Card } from "@/components/ui/card";
import { withUser } from "@/db";
import { aiConversations, aiMemories, aiMessages, consents } from "@/db/schema";
import { Chat, DeleteConversationButton, MemoryList } from "@/features/ai/chat";
import { AiConsentToggle } from "@/features/profile/profile-forms";
import { cn } from "@/lib/utils";
import { MENTOR_MODES, type MentorMode, aiConfigured } from "@/server/ai/agent";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("ai") };
}

export default async function AiPage({ searchParams }: { searchParams: Promise<{ c?: string; mode?: string }> }) {
  const viewer = await requireViewer();
  const [t, sp] = await Promise.all([getTranslations("ai"), searchParams]);
  const userId = viewer.user.id;
  const requested = sp.c && /^[0-9a-f-]{36}$/i.test(sp.c) ? sp.c : null;

  const data = await withUser(userId, async (tx) => {
    const [consent] = await tx.select({ id: consents.id }).from(consents).where(and(eq(consents.userId, userId), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt)));
    const conversations = await tx.select({ id: aiConversations.id, title: aiConversations.title }).from(aiConversations).where(eq(aiConversations.userId, userId)).orderBy(desc(aiConversations.updatedAt)).limit(30);
    const current = requested ? conversations.find((c) => c.id === requested) ?? null : null;
    const messages = current
      ? await tx.select({ id: aiMessages.id, role: aiMessages.role, text: aiMessages.text, toolsUsed: aiMessages.toolsUsed }).from(aiMessages).where(eq(aiMessages.conversationId, current.id)).orderBy(asc(aiMessages.createdAt))
      : [];
    const memories = await tx.select({ id: aiMemories.id, fact: aiMemories.fact }).from(aiMemories).where(eq(aiMemories.userId, userId)).orderBy(asc(aiMemories.createdAt));
    return { consent: Boolean(consent), conversations, current, messages, memories };
  });
  const configured = await aiConfigured();

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {!configured && <Alert tone="accent" className="mb-4">{t("localMode")}</Alert>}
      {configured && !data.consent && (
        <Card className="mb-4 flex flex-col gap-3">
          <p className="font-bold text-text">{t("consent.title")}</p>
          <p className="text-sm text-muted">{t("consent.description")}</p>
          <AiConsentToggle initial={false} />
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Chat key={data.current?.id ?? "new"} conversationId={data.current?.id ?? null} initial={data.messages} disabled={configured && !data.consent} initialMode={(MENTOR_MODES as readonly string[]).includes(sp.mode ?? "") ? (sp.mode as MentorMode) : "chat"} />
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-2">
            <Link href="/ai" className="mb-1 inline-flex items-center gap-2 text-sm font-semibold text-accent-ink"><MessageSquarePlus className="size-4" aria-hidden />{t("newChat")}</Link>
            {data.conversations.length === 0 ? <p className="text-sm text-muted">{t("noChats")}</p> : (
              <ul className="flex flex-col">
                {data.conversations.map((c) => (
                  <li key={c.id} className={cn("flex items-center gap-1 rounded-control", c.id === data.current?.id && "bg-accent-soft")}>
                    <Link href={`/ai?c=${c.id}`} className="min-w-0 flex-1 truncate px-2 py-1.5 text-sm text-text">{c.title}</Link>
                    <DeleteConversationButton id={c.id} label={t("deleteChat")} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card><MemoryList memories={data.memories} /></Card>
          <p className="text-xs text-muted">{t("disclaimer")}</p>
        </div>
      </div>
    </>
  );
}
