"use client";
import { Check, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { MAX_GOALS } from "@/features/onboarding/schema";
import {
  ClassPicker,
  isSchoolClassComplete,
  SchoolPicker,
  type CityOption,
  type SchoolClassValue,
  type SchoolOption,
} from "@/features/onboarding/school-class-fields";
import { translateDynamic } from "@/i18n/dynamic";
import { LOCALE_LABELS, LOCALES, type Locale } from "@/i18n/config";
import { deleteAccount, setAiConsent, updateGoals, updateMaterialsLocale, updateName, updateSchoolClass, type ActionResult } from "./actions";

function useAction() {
  const t = useTranslations("profile");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  function run(fn: () => Promise<ActionResult>, onOk?: () => void) {
    setStatus(null);
    start(async () => {
      const res = await fn().catch(() => ({ ok: false as const, error: "network" }));
      if (res.ok) {
        setStatus({ ok: true, message: t("saved") });
        onOk?.();
        router.refresh();
      } else {
        setStatus({ ok: false, message: translateDynamic(t, `errors.${res.error}`, "errors.generic") });
      }
    });
  }
  return { pending, status, run };
}

function Status({ status }: { status: { ok: boolean; message: string } | null }) {
  if (!status) return null;
  return status.ok ? (
    <p role="status" className="flex items-center gap-1.5 text-sm font-semibold text-accent-ink">
      <Check className="size-4" aria-hidden />
      {status.message}
    </p>
  ) : (
    <Alert>{status.message}</Alert>
  );
}

export function NameForm({ initial }: { initial: string }) {
  const t = useTranslations("profile");
  const [name, setName] = useState(initial);
  const { pending, status, run } = useAction();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => updateName(name));
      }}
    >
      <Field label={t("name")}>
        {(p) => <Input {...p} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <div className="flex items-center gap-4">
        <Button type="submit" variant="secondary" loading={pending} disabled={!name.trim() || name === initial}>
          {t("save")}
        </Button>
        <Status status={status} />
      </div>
    </form>
  );
}

export function SchoolClassEditor({
  cities,
  schools,
  initial,
  summary,
}: {
  cities: CityOption[];
  schools: SchoolOption[];
  initial: SchoolClassValue;
  summary: ReactNode;
}) {
  const t = useTranslations("profile");
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initial);
  const { pending, status, run } = useAction();
  if (!editing) {
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">{summary}</div>
        <div className="flex items-center gap-3">
          <Status status={status} />
          <Button variant="secondary" onClick={() => setEditing(true)}>
            {t("change")}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <SchoolPicker cities={cities} schools={schools} value={value} onChange={setValue} />
      {value.schoolId && <ClassPicker schools={schools} value={value} onChange={setValue} />}
      <p className="text-sm text-muted">{t("classChangeNote")}</p>
      {status && !status.ok && <Status status={status} />}
      <div className="flex gap-3">
        <Button
          loading={pending}
          disabled={!isSchoolClassComplete(value)}
          onClick={() =>
            run(
              () =>
                updateSchoolClass({
                  cityId: value.cityId,
                  schoolId: value.schoolId,
                  grade: value.grade ?? 0,
                  letter: value.letter,
                }),
              () => setEditing(false),
            )
          }
        >
          {t("save")}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setValue(initial);
            setEditing(false);
          }}
        >
          {t("cancel")}
        </Button>
      </div>
    </div>
  );
}

export function MaterialsLocaleSelect({ initial }: { initial: Locale }) {
  const t = useTranslations("profile");
  const [value, setValue] = useState(initial);
  const { pending, status, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <Field label={t("materialsLocale")} hint={t("materialsLocaleHint")}>
        {(p) => (
          <Select
            {...p}
            value={value}
            disabled={pending}
            onChange={(e) => {
              const next = e.target.value as Locale;
              setValue(next);
              run(() => updateMaterialsLocale(next));
            }}
          >
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {LOCALE_LABELS[l]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Status status={status} />
    </div>
  );
}

export function GoalsEditor({ initial }: { initial: string[] }) {
  const t = useTranslations("profile");
  const [goals, setGoals] = useState(initial);
  const [draft, setDraft] = useState("");
  const { pending, status, run } = useAction();
  const dirty = JSON.stringify(goals) !== JSON.stringify(initial);
  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const g = draft.trim();
          if (g && goals.length < MAX_GOALS) {
            setGoals([...goals, g]);
            setDraft("");
          }
        }}
      >
        <Input
          aria-label={t("goalPlaceholder")}
          placeholder={t("goalPlaceholder")}
          value={draft}
          maxLength={120}
          disabled={goals.length >= MAX_GOALS}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button type="submit" variant="secondary" size="icon" className="h-12 w-12" aria-label={t("addGoal")} disabled={!draft.trim() || goals.length >= MAX_GOALS}>
          <Plus className="size-5" />
        </Button>
      </form>
      {goals.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {goals.map((g, i) => (
            <li key={`${g}-${i}`} className="flex items-center justify-between gap-3 rounded-field bg-surface-2 px-4 py-3 text-[15px]">
              <span className="min-w-0 break-words">{g}</span>
              <button type="button" onClick={() => setGoals(goals.filter((_, j) => j !== i))} className="shrink-0 rounded-lg p-1 text-muted hover:text-text" aria-label={t("removeGoal")}>
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("goalsEmpty")}</p>
      )}
      <div className="flex items-center gap-4">
        <Button variant="secondary" loading={pending} disabled={!dirty} onClick={() => run(() => updateGoals(goals))}>
          {t("save")}
        </Button>
        <Status status={status} />
      </div>
    </div>
  );
}

export function AiConsentToggle({ initial }: { initial: boolean }) {
  const t = useTranslations("profile");
  const [checked, setChecked] = useState(initial);
  const { pending, status, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <Checkbox
        checked={checked}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked;
          setChecked(next);
          run(() => setAiConsent(next));
        }}
        label={t("aiConsent.label")}
        description={t("aiConsent.description")}
      />
      <Status status={status} />
    </div>
  );
}

export function DeleteAccountDialog() {
  const t = useTranslations("profile.delete");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const word = t("word");
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="secondary" className="text-danger">
          <Trash2 className="size-4" aria-hidden />
          {t("button")}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 animate-fade-in rounded-card bg-surface p-6 shadow-pop outline-none">
          <Dialog.Title className="text-lg font-extrabold text-text">{t("title")}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-relaxed text-muted">{t("description")}</Dialog.Description>
          <form
            className="mt-5 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              start(async () => {
                const res = await deleteAccount(confirmation, word).catch(() => ({ ok: false as const, error: "network" }));
                if (!res.ok) {
                  setError(res.error === "confirmation" ? t("mismatch") : t("failed"));
                  return;
                }
                router.replace("/");
                router.refresh();
              });
            }}
          >
            <Field label={t("prompt", { word })}>
              {(p) => <Input {...p} value={confirmation} autoComplete="off" onChange={(e) => setConfirmation(e.target.value)} />}
            </Field>
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-end gap-3">
              <Dialog.Close asChild>
                <Button type="button" variant="ghost">
                  {t("cancel")}
                </Button>
              </Dialog.Close>
              <Button type="submit" variant="danger" loading={pending} disabled={confirmation.trim().toUpperCase() !== word.toUpperCase()}>
                {t("confirm")}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
