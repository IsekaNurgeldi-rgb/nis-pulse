import { ListChecks, Search } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { AutoSubmitForm } from "@/components/ui/auto-submit-form";
import { TaskForm, TaskItem } from "@/features/tasks/task-ui";
import { localDate } from "@/lib/dates";
import { getSubjects } from "@/server/schedule";
import { requireViewer } from "@/server/session";
import { getTasks } from "@/server/tasks";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("tasks") };
}

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; subject?: string }> }) {
  const viewer = await requireViewer();
  const [t, format, locale, sp] = await Promise.all([getTranslations("tasks"), getFormatter(), getLocale(), searchParams]);
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const today = localDate(new Date(), tz);
  const status = sp.status === "done" || sp.status === "all" ? sp.status : "open";
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 100);
  const subject = sp.subject ?? "";
  const classId = viewer.profile.classId;
  const canManageClass = viewer.roles.some(
    (r) => (r.role === "class_editor" && r.classId === classId) || (r.role === "school_admin" && r.schoolId === viewer.profile.schoolId) || r.role === "platform_admin",
  );
  const [tasks, subjects] = await Promise.all([getTasks(viewer.user.id, classId, locale), getSubjects(viewer.user.id, locale)]);
  const shown = tasks.filter(
    (x) =>
      (status === "all" || (status === "done" ? x.done : !x.done)) &&
      (!subject || x.subjectId === subject) &&
      (!q || x.title.toLowerCase().includes(q) || (x.description ?? "").toLowerCase().includes(q)),
  );
  const fmt = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { day: "numeric", month: "short", weekday: "short", timeZone: "UTC" });

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="mb-5 flex flex-wrap gap-3">
        <TaskForm subjects={subjects} mode="personal" />
        {canManageClass && <TaskForm subjects={subjects} mode="class" />}
      </div>
      <AutoSubmitForm action="/tasks" className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input name="q" defaultValue={sp.q ?? ""} placeholder={t("search")} aria-label={t("search")} className="h-10 w-full rounded-control border border-border bg-surface pr-3 pl-9 text-sm outline-none focus:border-accent" />
        </div>
        <select name="status" defaultValue={status} aria-label={t("status")} className="h-10 rounded-control border border-border bg-surface px-3 text-sm">
          {(["open", "done", "all"] as const).map((s) => (
            <option key={s} value={s}>
              {t(`statuses.${s}`)}
            </option>
          ))}
        </select>
        <select name="subject" defaultValue={subject} aria-label={t("fields.subject")} className="h-10 min-w-0 max-w-full rounded-control border border-border bg-surface px-3 text-sm">
          <option value="">{t("allSubjects")}</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {/* Selects apply at once; Enter in the search box submits. Kept for no-JS. */}
        <button type="submit" className="sr-only">
          {t("apply")}
        </button>
      </AutoSubmitForm>
      <Card>
        {shown.length === 0 ? (
          <EmptyState
            icon={<ListChecks className="size-6" aria-hidden />}
            title={tasks.length === 0 ? t("emptyTitle") : t("noMatches")}
            description={tasks.length === 0 ? t("emptyDescription") : undefined}
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {shown.map((task) => (
              <TaskItem key={`${task.kind}-${task.id}`} task={task} canManageClass={canManageClass} overdue={Boolean(task.dueDate && task.dueDate < today)} dueLabel={task.dueDate ? fmt(task.dueDate) : null} subjects={subjects} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
