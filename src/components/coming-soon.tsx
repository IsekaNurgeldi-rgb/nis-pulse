import { Construction } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { NAV, type SectionKey } from "@/components/shell/nav-config";
import { Card, EmptyState } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";

/** Honest state for a section that is not built yet. No fake data, no dead buttons. */
export async function ComingSoon({ section }: { section: SectionKey }) {
  const t = await getTranslations();
  const item = NAV[section];
  const Icon = item.icon;
  return (
    <>
      <PageHeader title={t(`nav.${section}`)} description={t(`sections.${section}`)} />
      <Card>
        <EmptyState
          icon={<Icon className="size-6" aria-hidden />}
          title={t("comingSoon.title", { stage: item.stage ?? 0 })}
          description={t("comingSoon.description")}
        />
        <p className="flex items-center justify-center gap-2 pb-2 text-xs text-muted">
          <Construction className="size-3.5" aria-hidden />
          {t("comingSoon.noFakeData")}
        </p>
      </Card>
    </>
  );
}
