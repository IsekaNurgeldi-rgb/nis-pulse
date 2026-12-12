import { and, eq, isNull } from "drizzle-orm";
import { Download } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { LocaleSwitcher, ThemeSwitcher } from "@/components/preferences";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { withUser } from "@/db";
import { consents } from "@/db/schema";
import {
  AiConsentToggle,
  DeleteAccountDialog,
  GoalsEditor,
  MaterialsLocaleSelect,
  NameForm,
  SchoolClassEditor,
} from "@/features/profile/profile-forms";
import { pickLocalized } from "@/i18n/localized";
import { getSchoolDirectory } from "@/server/reference";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("profile") };
}

function Section({ id, title, description, children }: { id?: string; title: string; description?: string; children: ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-24">
      <CardHeader title={title} description={description} />
      {children}
    </Card>
  );
}

export default async function ProfilePage() {
  const viewer = await requireViewer();
  const [t, locale] = await Promise.all([getTranslations("profile"), getLocale()]);
  const directory = await getSchoolDirectory(locale);
  const { profile, settings } = viewer;
  const aiConsent = await withUser(viewer.user.id, async (tx) => {
    const rows = await tx
      .select({ id: consents.id })
      .from(consents)
      .where(and(eq(consents.userId, viewer.user.id), eq(consents.kind, "ai_processing"), isNull(consents.revokedAt)));
    return rows.length > 0;
  });

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="flex flex-col gap-4 md:gap-5">
        <Section title={t("account")}>
          <div className="flex flex-col gap-5">
            <NameForm initial={viewer.user.name} />
            <div>
              <p className="text-sm font-semibold text-text">{t("email")}</p>
              <p className="mt-1 text-[15px] break-all text-muted">{viewer.user.email}</p>
            </div>
          </div>
        </Section>

        <Section title={t("schoolTitle")}>
          <SchoolClassEditor
            cities={directory.cities}
            schools={directory.schools}
            initial={{
              cityId: profile.cityId ?? "",
              schoolId: profile.schoolId ?? "",
              grade: profile.classGrade ?? null,
              letter: profile.classLetter ?? "",
            }}
            summary={
              <div className="flex flex-col gap-1">
                <p className="text-[15px] font-bold text-text">
                  {profile.schoolName ? pickLocalized(profile.schoolName, locale) : "—"}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                  {profile.cityName && pickLocalized(profile.cityName, locale)}
                  {profile.classGrade && ` · ${t("classValue", { label: `${profile.classGrade}${profile.classLetter}` })}`}
                  {profile.classStatus === "unverified" && <Badge tone="warning">{t("unverified")}</Badge>}
                </p>
              </div>
            }
          />
        </Section>

        <Section title={t("languageTitle")}>
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-text">{t("uiLocale")}</p>
              <LocaleSwitcher className="self-start" />
            </div>
            {settings && <MaterialsLocaleSelect initial={settings.materialsLocale} />}
          </div>
        </Section>

        <Section title={t("appearance")}>
          <ThemeSwitcher showLabels className="self-start" />
        </Section>

        <Section id="goals" title={t("goalsTitle")} description={t("goalsDescription")}>
          <GoalsEditor initial={profile.goals} />
        </Section>

        <Section title={t("privacyTitle")} description={t("privacyDescription")}>
          <AiConsentToggle initial={aiConsent} />
        </Section>

        <Section title={t("dataTitle")} description={t("dataDescription")}>
          <div className="flex flex-col gap-3 sm:flex-row">
            <a
              href="/api/me/export"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-control border border-border bg-surface px-5 text-[15px] font-semibold text-text transition-colors hover:border-border-strong hover:bg-surface-2"
            >
              <Download className="size-4" aria-hidden />
              {t("export")}
            </a>
            <DeleteAccountDialog />
          </div>
        </Section>
      </div>
    </>
  );
}
