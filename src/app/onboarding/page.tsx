import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Logo } from "@/components/logo";
import { LocaleSwitcher } from "@/components/preferences";
import { OnboardingWizard } from "@/features/onboarding/onboarding-wizard";
import { isLocale } from "@/i18n/config";
import { getSchoolDirectory } from "@/server/reference";
import { getViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("onboarding");
  return { title: t("metaTitle") };
}

export default async function OnboardingPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (viewer.profile?.onboardedAt) redirect("/home");
  const locale = await getLocale();
  const directory = await getSchoolDirectory(locale);
  return (
    <div className="flex min-h-dvh flex-col px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-10">
      <header className="mx-auto flex w-full max-w-lg items-center justify-between">
        <Logo />
        <LocaleSwitcher compact />
      </header>
      <main className="flex flex-1 flex-col justify-center py-8">
        <OnboardingWizard
          cities={directory.cities}
          schools={directory.schools}
          defaultName={viewer.user.name}
          defaultLocale={isLocale(locale) ? locale : "ru"}
        />
      </main>
    </div>
  );
}
