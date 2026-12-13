import { getTranslations } from "next-intl/server";
import { PreferencesSync } from "@/components/preferences";
import { AppShell } from "@/components/shell/app-shell";
import { ReminderScheduler } from "@/features/diary/reminder-scheduler";
import { OfflineSync } from "@/features/offline/offline-sync";
import { requireViewer } from "@/server/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  const t = await getTranslations("common");
  const { profile, settings } = viewer;
  const classLabel =
    profile.classGrade && profile.classLetter ? t("classLabel", { grade: profile.classGrade, letter: profile.classLetter }) : null;
  return (
    <AppShell userName={viewer.user.name} classLabel={classLabel} showAdmin={viewer.isAnyAdmin}>
      {settings && <PreferencesSync uiLocale={settings.uiLocale} theme={settings.theme} />}
      <ReminderScheduler />
      <OfflineSync userId={viewer.user.id} />
      {children}
    </AppShell>
  );
}
