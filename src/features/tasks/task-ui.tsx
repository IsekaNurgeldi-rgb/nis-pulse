"use client";
import { ExternalLink, Plus, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import type { TaskView } from "@/server/tasks";
import { createHomework, createPersonalTask, deleteHomework, deletePersonalTask, setHomeworkDone, setPersonalTaskDone } from "./actions";

export function TaskForm({ subjects, mode }: { subjects: { id: string; name: string }[]; mode: "personal" | "class" }) {
  const t = useTranslations("tasks");
  const router = useRouter();
  const [open, setOpen] = useState(false);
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
          const res = await (mode === "personal" ? createPersonalTask(input) : createHomework(input)).catch(() => ({ ok: false as const, error: "network" }));
          if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <p className="font-bold text-text">{t(mode === "personal" ? "newPersonal" : "newClass")}</p>
      <Field label={t("fields.title")}>{(p) => <Input {...p} name="title" required maxLength={200} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("fields.subject")}>
          {(p) => (
            <Select {...p} name="subjectId" defaultValue="">
              <option value="">{t("fields.noSubject")}</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("fields.dueDate")}>{(p) => <Input {...p} name="dueDate" type="date" />}</Field>
      </div>
      <Field label={t("fields.description")}>
        {(p) => (
          <textarea
            {...p}
            name="description"
            rows={3}
            maxLength={4000}
            className="w-full rounded-field border border-border bg-surface px-4 py-3 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-ring/40"
          />
        )}
      </Field>
      <Field label={t("fields.links")} hint={t("fields.linksHint")}>
        {(p) => <Input {...p} name="links" placeholder="https://…" />}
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

export function TaskItem({ task, canManageClass, overdue, dueLabel }: { task: TaskView; canManageClass: boolean; overdue: boolean; dueLabel: string | null }) {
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
  const canDelete = task.kind === "personal" || canManageClass;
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
