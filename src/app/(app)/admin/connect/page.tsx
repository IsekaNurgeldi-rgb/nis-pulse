import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Alert, Card, CardHeader } from "@/components/ui/card";
import { ConnectSettingsForm, SchoolSourceRow } from "@/features/connect/connect-admin";
import { CONNECT_PROVIDER_IDS, providerAvailability } from "@/lib/connect/providers";
import { getConnectSettings, getConnectStats, listSchoolSources, realDataFlag, senimConfig } from "@/server/connect";
import { getSchoolDirectory } from "@/server/reference";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("connectAdmin");
  return { title: t("title") };
}

export default async function ConnectAdminPage() {
  const viewer = await requireViewer();
  if (!viewer.isPlatformAdmin) redirect("/admin");
  const [t, tc, locale] = await Promise.all([getTranslations("connectAdmin"), getTranslations("grades.connect"), getLocale()]);
  const [settings, sources, stats, directory] = await Promise.all([getConnectSettings(viewer.user.id), listSchoolSources(viewer.user.id), getConnectStats(viewer.user.id), getSchoolDirectory(locale)]);
  const real = realDataFlag();
  const senimReady = senimConfig() !== null;
  const bySchool = new Map(sources.map((s) => [s.schoolId, s]));
  const totals = new Map<string, number>();
  for (const s of stats) totals.set(`${s.provider}:${s.outcome}`, (totals.get(`${s.provider}:${s.outcome}`) ?? 0) + s.count);

  return (
    <>
      <Link href="/admin" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t("back")}</Link>
      <PageHeader title={t("title")} description={t("description")} />
      <Alert tone="warning" className="mb-5">{t("noApi")}</Alert>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title={t("settingsTitle")} description={t("settingsDescription")} />
          <ConnectSettingsForm settings={settings} senimAllowed={senimReady && real} />
        </Card>

        <Card>
          <CardHeader title={t("healthTitle")} />
          <ul className="grid gap-2 sm:grid-cols-2">
            {CONNECT_PROVIDER_IDS.map((id) => (
              <li key={id} className="rounded-field border border-border px-4 py-3 text-sm">
                <span className="font-semibold text-text">{tc(`providers.${id}.name`)}</span>
                <span className="block text-muted">{tc(`availability.${providerAvailability(id, settings, real, { senim: senimReady })}`)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">{t(real ? "flagOn" : "flagOff")}</p>
          <p className="mt-1 text-xs text-muted">{t(senimReady ? "senimConfigured" : "senimNotConfigured")}</p>
        </Card>

        <Card className="overflow-x-auto">
          <CardHeader title={t("schoolsTitle")} description={t("schoolsDescription")} />
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-2 pr-3 font-semibold">{t("school")}</th>
                <th className="py-2 pr-3 font-semibold">{t("source")}</th>
                <th className="py-2 pr-3 font-semibold">{t("status")}</th>
                <th className="py-2 pr-3 font-semibold">{t("note")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {directory.schools.map((s) => {
                const row = bySchool.get(s.id);
                return (
                  <SchoolSourceRow
                    key={s.id}
                    schoolId={s.id}
                    name={s.name}
                    source={row?.source ?? "none"}
                    status={row?.status ?? "not_verified"}
                    note={row?.note ?? ""}
                  />
                );
              })}
            </tbody>
          </table>
        </Card>

        <Card className="overflow-x-auto">
          <CardHeader title={t("statsTitle")} description={t("statsDescription")} />
          {totals.size === 0 ? (
            <p className="text-sm text-muted">{t("statsEmpty")}</p>
          ) : (
            <table className="w-full min-w-[420px] text-sm">
              <thead>
                <tr className="text-left text-muted">
                  <th className="py-2 pr-3 font-semibold">{t("provider")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("outcome")}</th>
                  <th className="py-2 pr-3 text-right font-semibold">{t("count")}</th>
                </tr>
              </thead>
              <tbody>
                {[...totals.entries()].sort().map(([k, n]) => {
                  const [provider, outcome] = k.split(":");
                  return (
                    <tr key={k} className="border-t border-border">
                      <td className="py-2 pr-3">{tc(`providers.${provider as "demo"}.name`)}</td>
                      <td className="py-2 pr-3">{t(`outcomes.${outcome as "ok"}`)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{n}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
