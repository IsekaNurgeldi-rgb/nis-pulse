"use client";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { addChunks, addSource, deleteSource } from "./actions";

const KINDS = ["program", "objective", "topic", "criterion", "descriptor", "theory", "formula", "example", "mistake"] as const;

function useAction() {
  const t = useTranslations("knowledgeAdmin");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "danger" | "accent"; text: string } | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string; added?: number }>, form?: HTMLFormElement) =>
    start(async () => {
      setMsg(null);
      const r: { ok: boolean; error?: string; added?: number } = await fn().catch(() => ({ ok: false, error: "generic" }));
      if (!r.ok) setMsg({ tone: "danger", text: translateDynamic(t, `errors.${r.error}`, "errors.generic") });
      else {
        setMsg({ tone: "accent", text: r.added ? t("added", { n: r.added }) : t("saved") });
        form?.reset();
      }
      router.refresh();
    });
  return { t, pending, msg, run };
}

export function SourceForm() {
  const { t, pending, msg, run } = useAction();
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); const g = (k: string) => String(f.get(k) ?? ""); run(() => addSource({ title: g("title"), url: g("url"), publisher: g("publisher"), license: g("license"), language: g("language") as "ru" }), form); }}>
      <Field label={t("sourceTitle")}>{(p) => <Input {...p} name="title" required maxLength={300} />}</Field>
      <Field label={t("url")}>{(p) => <Input {...p} name="url" type="url" placeholder="https://…" />}</Field>
      <Field label={t("publisher")}>{(p) => <Input {...p} name="publisher" maxLength={200} />}</Field>
      <Field label={t("language")}>{(p) => <Select {...p} name="language" defaultValue="ru"><option value="ru">Русский</option><option value="kk">Қазақша</option><option value="en">English</option></Select>}</Field>
      <Field label={t("license")} hint={t("licenseHint")} className="sm:col-span-2">{(p) => <Input {...p} name="license" required minLength={5} maxLength={500} />}</Field>
      <div className="sm:col-span-2"><Button type="submit" loading={pending}>{t("addSource")}</Button></div>
      {msg && <Alert tone={msg.tone} className="sm:col-span-2">{msg.text}</Alert>}
    </form>
  );
}

export function ChunkForm({ sources, subjects }: { sources: { id: string; title: string }[]; subjects: { id: string; name: string }[] }) {
  const { t, pending, msg, run } = useAction();
  if (!sources.length) return <p className="text-sm text-muted">{t("needSource")}</p>;
  return (
    <form className="grid gap-4 sm:grid-cols-3" onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const f = new FormData(form);
      const g = (k: string) => String(f.get(k) ?? "");
      const num = (k: string) => (g(k) ? Number(g(k)) : null);
      run(() => addChunks({ sourceId: g("sourceId"), subjectId: g("subjectId") || null, grade: num("grade"), quarter: num("quarter"), kind: g("kind") as "topic", title: g("title"), text: g("text"), language: g("language") as "ru" }), form);
    }}>
      <Field label={t("source")}>{(p) => <Select {...p} name="sourceId">{sources.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</Select>}</Field>
      <Field label={t("subject")}>{(p) => <Select {...p} name="subjectId" defaultValue=""><option value="">{t("anySubject")}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
      <Field label={t("kind")}>{(p) => <Select {...p} name="kind" defaultValue="topic">{KINDS.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}</Select>}</Field>
      <Field label={t("grade")}>{(p) => <Select {...p} name="grade" defaultValue=""><option value="">{t("any")}</option>{Array.from({ length: 6 }, (_, i) => i + 7).map((n) => <option key={n} value={n}>{n}</option>)}</Select>}</Field>
      <Field label={t("quarter")}>{(p) => <Select {...p} name="quarter" defaultValue=""><option value="">{t("any")}</option>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</Select>}</Field>
      <Field label={t("language")}>{(p) => <Select {...p} name="language" defaultValue="ru"><option value="ru">Русский</option><option value="kk">Қазақша</option><option value="en">English</option></Select>}</Field>
      <Field label={t("chunkTitle")} className="sm:col-span-3">{(p) => <Input {...p} name="title" required maxLength={300} />}</Field>
      <Field label={t("text")} hint={t("textHint")} className="sm:col-span-3">{(p) => <textarea {...p} name="text" required rows={8} className="w-full rounded-field border border-border bg-surface px-4 py-3 font-mono text-sm outline-none focus:border-accent" />}</Field>
      <div className="sm:col-span-3"><Button type="submit" loading={pending}>{t("addChunks")}</Button></div>
      {msg && <Alert tone={msg.tone} className="sm:col-span-3">{msg.text}</Alert>}
    </form>
  );
}

export function DeleteSourceButton({ id }: { id: string }) {
  const { t, pending, run } = useAction();
  return <button type="button" aria-label={t("deleteSource")} disabled={pending} onClick={() => run(() => deleteSource(id))} className="rounded-control p-1.5 text-muted hover:text-danger"><Trash2 className="size-4" aria-hidden /></button>;
}
