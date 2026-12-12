import { CalendarDays, ChartLine, ShieldCheck, Sparkles, Sprout } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/logo";
import { LocaleSwitcher, ThemeSwitcher } from "@/components/preferences";
import { Button } from "@/components/ui/button";
import { getSession } from "@/server/session";

export default async function LandingPage() {
  if (await getSession()) redirect("/home");
  const t = await getTranslations("landing");
  const features = [
    { icon: CalendarDays, key: "schedule" },
    { icon: ChartLine, key: "grades" },
    { icon: Sparkles, key: "ai" },
    { icon: Sprout, key: "focus" },
  ] as const;

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-8 sm:px-8">
      <header className="flex items-center justify-between gap-3">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeSwitcher className="hidden sm:inline-flex" />
          <LocaleSwitcher compact />
        </div>
      </header>

      <main className="flex flex-1 flex-col justify-center py-14 sm:py-20">
        <div className="max-w-2xl animate-fade-up">
          <p className="mb-4 text-sm font-semibold text-accent-ink">{t("eyebrow")}</p>
          <h1 className="text-[34px] leading-[1.1] font-extrabold tracking-tight text-text sm:text-5xl">{t("title")}</h1>
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-muted">{t("subtitle")}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/sign-up">{t("ctaSignUp")}</Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/sign-in">{t("ctaSignIn")}</Link>
            </Button>
          </div>
        </div>

        <ul className="mt-16 grid gap-px overflow-hidden rounded-card border border-border bg-border sm:grid-cols-2">
          {features.map(({ icon: Icon, key }) => (
            <li key={key} className="flex gap-4 bg-surface p-5 sm:p-6">
              <Icon className="mt-0.5 size-5 shrink-0 text-accent-ink" aria-hidden />
              <div>
                <p className="font-bold text-text">{t(`features.${key}.title`)}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{t(`features.${key}.text`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </main>

      <footer className="flex flex-col gap-3 border-t border-border pt-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2">
          <ShieldCheck className="size-4 shrink-0 text-accent-ink" aria-hidden />
          {t("independent")}
        </p>
        <Link href="/privacy" className="font-semibold text-text hover:text-accent-ink">
          {t("privacyLink")}
        </Link>
      </footer>
    </div>
  );
}
