import { Search, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/field-server";
import { GrantRoleForm, RevokeRoleButton } from "@/features/admin/admin-forms";
import { translateDynamic } from "@/i18n/dynamic";
import { pickLocalized } from "@/i18n/localized";
import { listAuditForAdmin, listUsersForAdmin } from "@/server/admin";
import { getSchoolDirectory } from "@/server/reference";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("admin") };
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const viewer = await requireViewer();
  if (!viewer.isAnyAdmin) redirect("/home");
  const [t, format, locale] = await Promise.all([getTranslations("admin"), getFormatter(), getLocale()]);

  const directoryForLinks = await getSchoolDirectory(locale);
  const mySchoolIds = viewer.isPlatformAdmin
    ? directoryForLinks.schools.map((s) => s.id)
    : viewer.roles.filter((r) => r.role === "school_admin" && r.schoolId).map((r) => r.schoolId!);
  const toolsCard = (
    <Card>
      <CardHeader title={t("toolsTitle")} />
      <ul className="grid gap-2 sm:grid-cols-3">
        {([["/admin/calendar", "toolCalendar"], ...(viewer.isPlatformAdmin ? [["/admin/feedback", "toolFeedback"], ["/admin/knowledge", "toolKnowledge"], ["/admin/connect", "toolConnect"]] : [])] as [string, "toolCalendar" | "toolFeedback" | "toolKnowledge" | "toolConnect"][]).map(([href, key]) => (
          <li key={href}>
            <Link href={href} className="block rounded-field border border-border px-4 py-3 text-sm font-semibold text-text hover:border-accent hover:bg-accent-soft/40">{t(key)}</Link>
          </li>
        ))}
      </ul>
    </Card>
  );
  const schoolsCard = (
    <Card>
      <CardHeader title={t("schoolsTitle")} description={t("schoolsDescription")} />
      {mySchoolIds.length === 0 ? (
        <EmptyState icon={<ShieldCheck className="size-6" aria-hidden />} title={t("noSchools")} />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {directoryForLinks.schools
            .filter((s) => mySchoolIds.includes(s.id))
            .map((s) => (
              <li key={s.id}>
                <Link href={`/admin/school/${s.id}`} className="block rounded-field border border-border px-4 py-3 text-sm font-semibold text-text hover:border-accent hover:bg-accent-soft/40">
                  {s.name}
                </Link>
              </li>
            ))}
        </ul>
      )}
    </Card>
  );

  if (!viewer.isPlatformAdmin) {
    return (
      <>
        <PageHeader title={t("title")} description={t("subtitle")} />
        <div className="flex flex-col gap-4">
          {toolsCard}
          {schoolsCard}
        </div>
      </>
    );
  }

  const params = await searchParams;
  const q = (params.q ?? "").slice(0, 100);
  const page = Math.max(0, Number.parseInt(params.page ?? "0", 10) || 0);
  const [{ users, hasMore, total }, auditRows, directory] = await Promise.all([
    listUsersForAdmin(viewer.user.id, q, page),
    listAuditForAdmin(viewer.user.id),
    getSchoolDirectory(locale),
  ]);
  const pageHref = (p: number) => `/admin?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="flex flex-col gap-4 md:gap-5">
        {toolsCard}
        {schoolsCard}
        <Card>
          <CardHeader title={t("grantTitle")} description={t("grantDescription")} />
          <GrantRoleForm schools={directory.schools.map((s) => ({ id: s.id, name: s.name }))} />
        </Card>

        <Card>
          <CardHeader title={t("usersTitle", { total })} description={t("usersPrivacy")} />
          <form className="mb-4 flex gap-2" action="/admin">
            <Input name="q" defaultValue={q} placeholder={t("searchPlaceholder")} aria-label={t("searchPlaceholder")} />
            <Button type="submit" variant="secondary" size="icon" className="h-12 w-12" aria-label={t("search")}>
              <Search className="size-5" />
            </Button>
          </form>
          {users.length === 0 ? (
            <EmptyState title={t("noUsers")} />
          ) : (
            <ul className="divide-y divide-border">
              {users.map((u) => (
                <li key={u.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-text">{u.name}</p>
                    <p className="truncate text-sm text-muted">
                      {u.email} · {format.dateTime(u.createdAt, { dateStyle: "medium" })}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {u.roles.length === 0 && <span className="text-xs text-muted">{t("roles.student")}</span>}
                    {u.roles.map((r) => (
                      <RevokeRoleButton
                        key={r.id}
                        id={r.id}
                        label={[
                          t(`roles.${r.role}`),
                          r.schoolName ? pickLocalized(r.schoolName, locale) : null,
                          r.classGrade ? `${r.classGrade}${r.classLetter}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {(page > 0 || hasMore) && (
            <div className="mt-4 flex justify-between">
              {page > 0 ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href={pageHref(page - 1)}>{t("prev")}</Link>
                </Button>
              ) : (
                <span />
              )}
              {hasMore && (
                <Button asChild variant="ghost" size="sm">
                  <Link href={pageHref(page + 1)}>{t("next")}</Link>
                </Button>
              )}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title={t("auditTitle")} description={t("auditDescription")} />
          {auditRows.length === 0 ? (
            <EmptyState title={t("auditEmpty")} />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {auditRows.map((a) => (
                <li key={a.id} className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
                  <span className="shrink-0 text-muted tabular-nums">{format.dateTime(a.createdAt, { dateStyle: "short", timeStyle: "short" })}</span>
                  <span className="font-semibold text-text">{translateDynamic(t, `actions.${a.action}`, "system")}</span>
                  <span className="min-w-0 truncate text-muted">
                    {a.actorEmail ?? t("system")}
                    {typeof a.metadata.role === "string" ? ` · ${translateDynamic(t, `roles.${a.metadata.role}`, "roles.student")}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
