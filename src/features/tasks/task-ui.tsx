"use client";
import { ExternalLink, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import type { TaskView } from "@/server/tasks";
import { createHomework, createPersonalTask, deleteHomework, deletePersonalTask, setHomeworkDone, setPersonalTaskDone, updateTask } from "./actions";

export function TaskForm({ subjects, mode, initial, onClose }: { subjects: { id: string; name: string }[]; mode: "personal" | "class"; initial?: TaskView; onClose?: () => void }) {
  const t = useTranslations("tasks");
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(Boolean(initial));
  const open = isOpen;
  const setOpen = (v: boolean) => {
    setIsOpen(v);
    if (!v) onClose?.();
  };
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <Button variant={mode === "personal" ? "primary" : "secondary"} onClick={() => setOpen(true)}>
        {mode === "class" ? <Users className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
        {t(mode === "personal" ? "addPersonal" : "addClass")}
      </Button>
    );
  }
  return (
    <form
      className="flex w-full flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const links = String(f.get("links") ?? "")
          .split(/\s+/)
          .filter(Boolean);
        const input = {
          title: String(f.get("title") ?? ""),
          description: String(f.get("description") ?? ""),
          subjectId: String(f.get("subjectId") ?? "") || null,
          dueDate: String(f.get("dueDate") ?? "") || null,
          links,
        };
        setError(null);
        start(async () => {
          const res = await (initial ? updateTask(initial.kind, initial.id, input) : mode === "personal" ? createPersonalTask(input) : createHomework(input)).catch(() => ({ ok: false as const, error: "network" }));
          if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <p className="font-bold text-text">{initial ? t("editTitle") : t(mode === "personal" ? "newPersonal" : "newClass")}</p>
      <Field label={t("fields.title")}>{(p) => <Input {...p} name="title" required maxLength={200} defaultValue={initial?.title} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("fields.subject")}>
          {(p) => (
            <Select {...p} name="subjectId" defaultValue={initial?.subjectId ?? ""}>
              <option value="">{t("fields.noSubject")}</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("fields.dueDate")}>{(p) => <Input {...p} name="dueDate" type="date" defaultValue={initial?.dueDate ?? ""} />}</Field>
      </div>
      <Field label={t("fields.description")}>
        {(p) => (
          <textarea
            {...p}
            name="description"
            defaultValue={initial?.description ?? ""}
            rows={3}
            maxLength={4000}
            className="w-full rounded-field border border-border bg-surface px-4 py-3 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-ring/40"
          />
        )}
      </Field>
      <Field label={t("fields.links")} hint={t("fields.linksHint")}>
        {(p) => <Input {...p} name="links" placeholder="https://…" defaultValue={initial?.links.join(" ")} />}
      </Field>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-3">
        <Button type="submit" loading={pending}>
          {t("save")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

export function TaskItem({ task, canManageClass, overdue, dueLabel, subjects }: { task: TaskView; canManageClass: boolean; overdue: boolean; dueLabel: string | null; subjects: { id: string; name: string }[] }) {
  const t = useTranslations("tasks");
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [done, setDone] = useState(task.done);
  const [pending, start] = useTransition();
  const toggle = () => {
    const next = !done;
    setDone(next);
    start(async () => {
      const res = await (task.kind === "class" ? setHomeworkDone(task.id, next) : setPersonalTaskDone(task.id, next)).catch(() => ({ ok: false }));
      if (!res.ok) setDone(!next);
      router.refresh();
    });
  };
  const canDelete = task.kind === "personal" || canManageClass;
  if (editing) {
    return (
      <li>
        <TaskForm subjects={subjects} mode={task.kind} initial={task} onClose={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className={cn("flex gap-3 rounded-field bg-surface-2 px-4 py-3", done && "opacity-60")}>
      <input
        type="checkbox"
        checked={done}
        disabled={pending}
        onChange={toggle}
        aria-label={t("markDone", { title: task.title })}
        className="mt-1 size-5 shrink-0 cursor-pointer accent-[var(--accent)]"
      />
      <div className="min-w-0 flex-1">
        <p className={cn("font-semibold break-words text-text", done && "line-through")}>{task.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          <Badge tone={task.kind === "class" ? "accent" : "neutral"}>{t(task.kind === "class" ? "kindClass" : "kindPersonal")}</Badge>
          {task.subject && <span>{task.subject}</span>}
          {dueLabel && <span className={cn(overdue && !done && "font-semibold text-danger")}>{t("due", { date: dueLabel })}</span>}
        </p>
        {task.description && <p className="mt-2 text-sm whitespace-pre-line break-words text-text/80">{task.description}</p>}
        {task.links.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {task.links.map((l) => (
              <li key={l}>
                <a href={l} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-sm font-semibold text-accent-ink hover:underline">
                  <ExternalLink className="size-3.5" aria-hidden />
                  {(() => {
                    try {
                      return new URL(l).hostname;
                    } catch {
                      return l;
                    }
                  })()}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      {canDelete && (
        <button type="button" aria-label={t("edit")} className="h-8 shrink-0 rounded-lg p-1.5 text-muted hover:text-text" onClick={() => setEditing(true)}>
          <Pencil className="size-4" />
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          aria-label={t("delete")}
          className="h-8 shrink-0 rounded-lg p-1.5 text-muted hover:text-danger"
          onClick={() =>
            start(async () => {
              await (task.kind === "personal" ? deletePersonalTask(task.id) : deleteHomework(task.id));
              router.refresh();
            })
          }
        >
          <Trash2 className="size-4" />
        </button>
      )}
    </li>
  );
}

/** Compact row for the home page: tick a task off without leaving the dashboard. */
export function HomeTaskRow({ task, dueLabel, overdue }: { task: TaskView; dueLabel: string | null; overdue: boolean }) {
  const t = useTranslations("tasks");
  const router = useRouter();
  const [done, setDone] = useState(task.done);
  const [pending, start] = useTransition();
  const toggle = () => {
    const next = !done;
    setDone(next);
    start(async () => {
      const res = await (task.kind === "class" ? setHomeworkDone(task.id, next) : setPersonalTaskDone(task.id, next)).catch(() => ({ ok: false }));
      if (!res.ok) setDone(!next);
      router.refresh();
    });
  };
  return (
    <li className={cn("flex items-center gap-3 rounded-field bg-surface-2 px-4 py-2.5 text-[15px]", done && "opacity-60")}>
      <input type="checkbox" checked={done} disabled={pending} onChange={toggle} aria-label={t("markDone", { title: task.title })} className="size-5 shrink-0 cursor-pointer accent-[var(--accent)]" />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate font-semibold text-text", done && "line-through")}>{task.title}</span>
        {(task.subject || dueLabel) && (
          <span className="block truncate text-sm sm:hidden">
            {task.subject && <span className="text-muted">{task.subject}</span>}
            {task.subject && dueLabel && <span className="text-muted"> · </span>}
            {dueLabel && <span className={overdue ? "font-semibold text-danger" : "text-muted"}>{dueLabel}</span>}
          </span>
        )}
      </span>
      {dueLabel && <span className={cn("hidden shrink-0 text-sm sm:block", overdue ? "font-semibold text-danger" : "text-muted")}>{dueLabel}</span>}
    </li>
  );
}

/** Applies a filter form as soon as a select changes (no extra button). */
export function AutoSubmitForm({ children, ...props }: ComponentProps<"form">) {
  return (
    <form {...props} onChange={(e) => { if ((e.target as HTMLElement).tagName === "SELECT") e.currentTarget.requestSubmit(); }}>
      {children}
    </form>
  );
}
