import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/logo";
import { LocaleSwitcher } from "@/components/preferences";

const SECTIONS = ["collect", "why", "access", "ai", "storage", "minors", "rights", "contact"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("privacy");
  return { title: t("title") };
}

export default async function PrivacyPage() {
  const t = await getTranslations("privacy");
  return (
    <div className="mx-auto max-w-2xl px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-16">
      <header className="flex items-center justify-between">
        <Link href="/" aria-label="NIS Pulse">
          <Logo />
        </Link>
        <LocaleSwitcher compact />
      </header>
      <Link href="/" className="mt-10 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <h1 className="mt-4 text-[30px] font-extrabold tracking-tight text-text">{t("title")}</h1>
      <p className="mt-2 text-sm text-muted">{t("updated")}</p>
      <p className="mt-6 text-[16px] leading-relaxed text-text">{t("intro")}</p>
      <div className="mt-8 flex flex-col gap-7">
        {SECTIONS.map((s) => (
          <section key={s}>
            <h2 className="text-lg font-bold text-text">{t(`sections.${s}.title`)}</h2>
            <p className="mt-2 leading-relaxed text-muted">{t(`sections.${s}.text`)}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
