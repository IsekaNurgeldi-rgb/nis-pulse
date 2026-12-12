import { CalendarDays, Target } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { pickLocalized } from "@/i18n/localized";
import { dayPart, hourIn } from "@/lib/time";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("home") };
}

export default async function HomePage() {
  const viewer = await requireViewer();
  const [t, format, locale] = await Promise.all([getTranslations("home"), getFormatter(), getLocale()]);
  const { profile } = viewer;
  const tz = profile.cityTimezone ?? "Asia/Almaty";
  const now = new Date();
  const part = dayPart(hourIn(now, tz));
  const firstName = viewer.user.name.split(" ")[0];
  const classLabel = profile.classGrade ? `${profile.classGrade}${profile.classLetter}` : null;
  const schoolName = profile.schoolName ? pickLocalized(profile.schoolName, locale) : null;

  return (
    <>
      <PageHeader
        title={t(`greeting.${part}`, { name: firstName })}
        description={
          <span className="capitalize-first">
            {format.dateTime(now, { weekday: "long", day: "numeric", month: "long", timeZone: tz })}
          </span>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted">
        {schoolName && <span className="font-semibold text-text">{schoolName}</span>}
        {classLabel && <span>· {t("classShort", { label: classLabel })}</span>}
        {profile.classStatus === "unverified" && (
          <Badge tone="warning" title={t("unverifiedHint")}>
            {t("unverified")}
          </Badge>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 md:gap-5">
        <Card className="animate-fade-up">
          <CardHeader title={t("today.title")} />
          <EmptyState
            icon={<CalendarDays className="size-6" aria-hidden />}
            title={t("today.emptyTitle", { label: classLabel ?? "" })}
            description={t("today.emptyDescription")}
          />
        </Card>

        <Card className="animate-fade-up [animation-delay:60ms]">
          <CardHeader
            title={t("goals.title")}
            action={
              <Link href="/profile#goals" className="text-sm font-semibold text-accent-ink hover:underline">
                {t("goals.edit")}
              </Link>
            }
          />
          {profile.goals.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {profile.goals.map((g, i) => (
                <li key={i} className="flex items-start gap-3 rounded-field bg-surface-2 px-4 py-3 text-[15px]">
                  <Target className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />
                  <span className="min-w-0 break-words">{g}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<Target className="size-6" aria-hidden />}
              title={t("goals.emptyTitle")}
              description={t("goals.emptyDescription")}
            />
          )}
        </Card>
      </div>
    </>
  );
}
