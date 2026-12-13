"use client";
import { Bell, Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import { createReminder, deleteEntry, deleteReminder, saveEntry, setEntryDone } from "./actions";

export type EntryView = {
  id: string; kind: "note" | "todo" | "event"; title: string; body: string | null; category: string | null; date: string | null;
  startTime: string | null; endTime: string | null; recurrence: "none" | "daily" | "weekly" | "monthly"; repeatUntil: string | null;
  done: boolean; aiVisible: boolean; hasReminder: boolean;
};

const textarea = "w-full rounded-field border border-border bg-surface px-4 py-3 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-ring/40";

export function EntryForm({ entry, defaultDate, categories, onDone }: { entry?: EntryView; defaultDate: string; categories: string[]; onDone?: () => void }) {
  const t = useTranslations("diary");
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(entry));
  const [kind, setKind] = useState<EntryView["kind"]>(entry?.kind ?? "event");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <Button onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />{t("add")}</Button>;
  const close = () => { setOpen(false); onDone?.(); };
  return (
    <form className="flex w-full flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const g = (k: string) => String(f.get(k) ?? "");
        const remind = g("remind");
        setError(null);
        start(async () => {
          if (remind !== "" && typeof Notification !== "undefined" && Notification.permission === "default") await Notification.requestPermission().catch(() => undefined);
          const res = await saveEntry({
            id: entry?.id ?? null, kind, title: g("title"), body: g("body"), category: g("category"),
            date: g("date") || null, startTime: g("startTime") || null, endTime: g("endTime") || null,
            recurrence: (g("recurrence") || "none") as "none", repeatUntil: g("repeatUntil") || null,
            aiVisible: f.get("aiVisible") === "on", remindBefore: remind === "" ? null : Number(remind),
          }).catch(() => ({ ok: false as const, error: "network" }));
          if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          close();
          router.refresh();
        });
      }}>
      <div role="radiogroup" aria-label={t("fields.kind")} className="inline-flex gap-1 self-start rounded-control border border-border p-1">
        {(["event", "todo", "note"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn("rounded-md px-3 py-1.5 text-sm font-semibold", kind === k ? "bg-accent-soft text-accent-ink" : "text-muted")}>{t(`kinds.${k}`)}</button>
        ))}
      </div>
      <Field label={t("fields.title")}>{(p) => <Input {...p} name="title" required maxLength={200} defaultValue={entry?.title} />}</Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={kind === "event" ? t("fields.date") : t("fields.dueDate")}>{(p) => <Input {...p} key={kind} name="date" type="date" required={kind === "event"} defaultValue={entry ? (entry.date ?? "") : kind === "note" ? "" : defaultDate} />}</Field>
        <Field label={t("fields.start")}>{(p) => <Input {...p} name="startTime" type="time" defaultValue={entry?.startTime?.slice(0, 5) ?? ""} />}</Field>
        <Field label={t("fields.end")}>{(p) => <Input {...p} name="endTime" type="time" defaultValue={entry?.endTime?.slice(0, 5) ?? ""} />}</Field>
        <Field label={t("fields.recurrence")}>{(p) => <Select {...p} name="recurrence" defaultValue={entry?.recurrence ?? "none"}>{(["none", "daily", "weekly", "monthly"] as const).map((r) => <option key={r} value={r}>{t(`recurrence.${r}`)}</option>)}</Select>}</Field>
        <Field label={t("fields.repeatUntil")}>{(p) => <Input {...p} name="repeatUntil" type="date" defaultValue={entry?.repeatUntil ?? ""} />}</Field>
        <Field label={t("fields.remind")}>{(p) => (
          <Select {...p} name="remind" defaultValue={entry?.hasReminder ? "15" : ""}>
            <option value="">{t("remind.none")}</option>
            <option value="0">{t("remind.atTime")}</option>
            <option value="15">{t("remind.min", { n: 15 })}</option>
            <option value="60">{t("remind.hour")}</option>
            <option value="1440">{t("remind.day")}</option>
          </Select>
        )}</Field>
      </div>
      <Field label={t("fields.category")}>{(p) => <><Input {...p} name="category" maxLength={50} list="diary-categories" defaultValue={entry?.category ?? ""} placeholder={t("fields.categoryPlaceholder")} /><datalist id="diary-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist></>}</Field>
      <Field label={t("fields.body")}>{(p) => <textarea {...p} name="body" rows={4} maxLength={20000} defaultValue={entry?.body ?? ""} className={textarea} />}</Field>
      <Checkbox name="aiVisible" defaultChecked={entry?.aiVisible ?? false} label={t("fields.aiVisible")} />
      <p className="-mt-2 text-xs text-muted">{t("remind.note")}</p>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2"><Button type="submit" loading={pending}>{t("save")}</Button><Button type="button" variant="ghost" onClick={close}>{t("cancel")}</Button></div>
    </form>
  );
}

export function EntryCard({ entry, date, categories }: { entry: EntryView; date?: string; categories: string[] }) {
  const t = useTranslations("diary");
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  if (editing) return <EntryForm entry={entry} defaultDate={date ?? entry.date ?? ""} categories={categories} onDone={() => setEditing(false)} />;
  const run = (fn: () => Promise<unknown>) => start(async () => { await fn().catch(() => null); router.refresh(); });
  return (
    <div className={cn("flex items-start gap-3 rounded-field border-l-4 bg-surface-2 p-3", entry.kind === "event" ? "border-l-accent" : entry.kind === "todo" ? "border-l-warning" : "border-l-border")}>
      {entry.kind === "todo" && (
        <button type="button" role="checkbox" aria-checked={entry.done} aria-label={t("markDone", { title: entry.title })} disabled={pending} onClick={() => run(() => setEntryDone(entry.id, !entry.done))}
          className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border", entry.done ? "border-accent bg-accent text-on-accent" : "border-border bg-surface")}>
          {entry.done && <Check className="size-3.5" aria-hidden />}
        </button>
      )}
      <div className="min-w-0 flex-1">
        <p className={cn("font-semibold text-text", entry.done && "text-muted line-through")}>
          {entry.startTime && <span className="mr-2 tabular-nums text-muted">{entry.startTime.slice(0, 5)}{entry.endTime ? `–${entry.endTime.slice(0, 5)}` : ""}</span>}
          {entry.title}
        </p>
        {entry.body && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-muted">{entry.body}</p>}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge>{t(`kinds.${entry.kind}`)}</Badge>
          {entry.category && <Badge>{entry.category}</Badge>}
          {entry.recurrence !== "none" && <Badge>{t(`recurrence.${entry.recurrence}`)}</Badge>}
          {entry.hasReminder && <Badge tone="accent"><Bell className="size-3" aria-hidden />{t("hasReminder")}</Badge>}
          {entry.aiVisible && <Badge>{t("aiVisibleBadge")}</Badge>}
        </div>
      </div>
      <button type="button" aria-label={t("edit")} onClick={() => setEditing(true)} className="rounded-control p-1.5 text-muted hover:text-text"><Pencil className="size-4" aria-hidden /></button>
      <button type="button" aria-label={t("delete")} disabled={pending} onClick={() => run(() => deleteEntry(entry.id))} className="rounded-control p-1.5 text-muted hover:text-danger"><Trash2 className="size-4" aria-hidden /></button>
    </div>
  );
}

const noopSubscribe = () => () => {};
const readNotificationPermission = () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

export function ReminderForm({ defaultDate }: { defaultDate: string }) {
  const t = useTranslations("diary");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // The server can't know the permission; "default" on the server keeps hydration consistent.
  const livePerm = useSyncExternalStore(noopSubscribe, readNotificationPermission, () => "default");
  const [asked, setPerm] = useState<string | null>(null);
  const perm = asked ?? livePerm;
  return (
    <form className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const g = (k: string) => String(f.get(k) ?? "");
        setError(null);
        start(async () => {
          if (typeof Notification !== "undefined" && Notification.permission === "default") setPerm(await Notification.requestPermission().catch(() => "default"));
          const res = await createReminder({ title: g("title"), description: g("description"), date: g("date"), time: g("time"), recurrence: (g("recurrence") || "none") as "none", sound: f.get("sound") === "on" }).catch(() => ({ ok: false as const, error: "network" }));
          if (!res.ok) return setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
          form.reset();
          router.refresh();
        });
      }}>
      <Field label={t("reminders.fields.title")}>{(p) => <Input {...p} name="title" required maxLength={200} />}</Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("reminders.fields.date")}>{(p) => <Input {...p} name="date" type="date" required defaultValue={defaultDate} />}</Field>
        <Field label={t("reminders.fields.time")}>{(p) => <Input {...p} name="time" type="time" required />}</Field>
      </div>
      <Field label={t("fields.recurrence")}>{(p) => <Select {...p} name="recurrence" defaultValue="none">{(["none", "daily", "weekly", "monthly"] as const).map((r) => <option key={r} value={r}>{t(`recurrence.${r}`)}</option>)}</Select>}</Field>
      <Field label={t("reminders.fields.description")}>{(p) => <Input {...p} name="description" maxLength={1000} />}</Field>
      <Checkbox name="sound" defaultChecked label={t("reminders.fields.sound")} />
      <p className="text-xs text-muted">{perm === "granted" ? t("reminders.channelSystem") : perm === "denied" ? t("reminders.channelDenied") : perm === "unsupported" ? t("reminders.channelUnsupported") : t("reminders.channelAsk")}</p>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" loading={pending} className="self-start"><Bell className="size-4" aria-hidden />{t("reminders.add")}</Button>
    </form>
  );
}

export function DeleteReminder({ id }: { id: string }) {
  const t = useTranslations("diary");
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button type="button" aria-label={t("reminders.delete")} disabled={pending} onClick={() => start(async () => { await deleteReminder(id).catch(() => null); router.refresh(); })} className="rounded-control p-1.5 text-muted hover:text-danger"><Trash2 className="size-4" aria-hidden /></button>;
}
