"use client";
import { ArrowLeft, ArrowRight, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { LOCALE_LABELS, LOCALES, type Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { completeOnboarding } from "./actions";
import { MAX_GOALS } from "./schema";
import {
  ClassPicker,
  emptySchoolClass,
  isSchoolClassComplete,
  SchoolPicker,
  type CityOption,
  type SchoolClassValue,
  type SchoolOption,
} from "./school-class-fields";

const STEPS = ["about", "school", "class", "goals", "consents"] as const;
type Step = (typeof STEPS)[number];

export function OnboardingWizard({
  cities,
  schools,
  defaultName,
  defaultLocale,
}: {
  cities: CityOption[];
  schools: SchoolOption[];
  defaultName: string;
  defaultLocale: Locale;
}) {
  const t = useTranslations("onboarding");
  const router = useRouter();
  const [step, setStep] = useState<Step>("about");
  const [name, setName] = useState(defaultName);
  const [uiLocale, setUiLocale] = useState<Locale>(defaultLocale);
  const [materialsLocale, setMaterialsLocale] = useState<Locale>(defaultLocale);
  const [place, setPlace] = useState<SchoolClassValue>(emptySchoolClass);
  const [goals, setGoals] = useState<string[]>([]);
  const [goalDraft, setGoalDraft] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [ageGroup, setAgeGroup] = useState<"adult" | "minor" | null>(null);
  const [parentalConsent, setParentalConsent] = useState(false);
  const [aiConsent, setAiConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const index = STEPS.indexOf(step);
  const canContinue: Record<Step, boolean> = {
    about: name.trim().length > 0,
    school: Boolean(place.cityId && place.schoolId),
    class: isSchoolClassComplete(place),
    goals: true,
    consents: acceptTerms && ageGroup !== null && (ageGroup === "adult" || parentalConsent),
  };

  function addGoal() {
    const g = goalDraft.trim();
    if (!g || goals.length >= MAX_GOALS) return;
    setGoals([...goals, g.slice(0, 120)]);
    setGoalDraft("");
  }

  function submit() {
    setError(null);
    start(async () => {
      const res = await completeOnboarding({
        name,
        uiLocale,
        materialsLocale,
        cityId: place.cityId,
        schoolId: place.schoolId,
        grade: place.grade ?? 0,
        letter: place.letter,
        goals,
        acceptTerms: acceptTerms as true,
        ageGroup: ageGroup ?? "minor",
        parentalConsent,
        aiConsent,
      }).catch(() => ({ ok: false as const, error: "network" }));
      if (!res.ok) {
        setError(translateDynamic(t, `errors.${res.error}`, "errors.generic"));
        return;
      }
      router.replace("/home");
      router.refresh();
    });
  }

  return (
    <div className="mx-auto w-full max-w-lg">
      <div className="mb-6 flex items-center gap-1.5" aria-hidden>
        {STEPS.map((s, i) => (
          <span
            key={s}
            className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", i <= index ? "bg-accent" : "bg-border")}
          />
        ))}
      </div>
      <p className="text-sm font-semibold text-accent-ink">{t("progress", { current: index + 1, total: STEPS.length })}</p>
      <h1 className="mt-1 text-[26px] font-extrabold tracking-tight text-text">{t(`steps.${step}.title`)}</h1>
      <p className="mt-2 text-muted">{t(`steps.${step}.subtitle`)}</p>

      <Card key={step} className="mt-6 animate-fade-up">
        {step === "about" && (
          <div className="flex flex-col gap-5">
            <Field label={t("name")}>
              {(p) => <Input {...p} value={name} maxLength={60} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />}
            </Field>
            <Field label={t("uiLocale")}>
              {(p) => (
                <Select {...p} value={uiLocale} onChange={(e) => setUiLocale(e.target.value as Locale)}>
                  {LOCALES.map((l) => (
                    <option key={l} value={l}>
                      {LOCALE_LABELS[l]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t("materialsLocale")} hint={t("materialsLocaleHint")}>
              {(p) => (
                <Select {...p} value={materialsLocale} onChange={(e) => setMaterialsLocale(e.target.value as Locale)}>
                  {LOCALES.map((l) => (
                    <option key={l} value={l}>
                      {LOCALE_LABELS[l]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        )}

        {step === "school" && <SchoolPicker cities={cities} schools={schools} value={place} onChange={setPlace} />}

        {step === "class" && <ClassPicker schools={schools} value={place} onChange={setPlace} />}

        {step === "goals" && (
          <div className="flex flex-col gap-4">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addGoal();
              }}
            >
              <Input
                aria-label={t("goalPlaceholder")}
                placeholder={t("goalPlaceholder")}
                value={goalDraft}
                maxLength={120}
                disabled={goals.length >= MAX_GOALS}
                onChange={(e) => setGoalDraft(e.target.value)}
              />
              <Button type="submit" variant="secondary" size="icon" className="h-12 w-12" aria-label={t("addGoal")} disabled={!goalDraft.trim() || goals.length >= MAX_GOALS}>
                <Plus className="size-5" />
              </Button>
            </form>
            {goals.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {goals.map((g, i) => (
                  <li key={`${g}-${i}`} className="flex items-center justify-between gap-3 rounded-field bg-surface-2 px-4 py-3 text-[15px]">
                    <span className="min-w-0 break-words">{g}</span>
                    <button
                      type="button"
                      onClick={() => setGoals(goals.filter((_, j) => j !== i))}
                      className="shrink-0 rounded-lg p-1 text-muted hover:text-text"
                      aria-label={t("removeGoal")}
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t("goalsEmpty")}</p>
            )}
          </div>
        )}

        {step === "consents" && (
          <div className="flex flex-col gap-5">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold text-text">{t("age.question")}</legend>
              {(["minor", "adult"] as const).map((a) => (
                <label
                  key={a}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-field border px-4 py-3 text-[15px] transition-colors",
                    ageGroup === a ? "border-accent bg-accent-soft/50" : "border-border hover:border-border-strong",
                  )}
                >
                  <input
                    type="radio"
                    name="age"
                    className="size-4 accent-[var(--accent)]"
                    checked={ageGroup === a}
                    onChange={() => setAgeGroup(a)}
                  />
                  {t(`age.${a}`)}
                </label>
              ))}
            </fieldset>
            {ageGroup === "minor" && (
              <Checkbox
                className="animate-fade-up"
                checked={parentalConsent}
                onChange={(e) => setParentalConsent(e.target.checked)}
                label={t("parental.label")}
                description={t("parental.description")}
              />
            )}
            <Checkbox
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              label={t.rich("terms", {
                link: (chunks) => (
                  <Link href="/privacy" target="_blank" className="font-semibold text-accent-ink underline-offset-2 hover:underline">
                    {chunks}
                  </Link>
                ),
              })}
            />
            <Checkbox
              checked={aiConsent}
              onChange={(e) => setAiConsent(e.target.checked)}
              label={t("ai.label")}
              description={t("ai.description")}
            />
          </div>
        )}

        {error && <Alert className="mt-5">{error}</Alert>}

        <div className="mt-7 flex items-center justify-between gap-3">
          {index > 0 ? (
            <Button type="button" variant="ghost" onClick={() => setStep(STEPS[index - 1])} disabled={pending}>
              <ArrowLeft className="size-4" aria-hidden />
              {t("back")}
            </Button>
          ) : (
            <span />
          )}
          {step === "consents" ? (
            <Button type="button" onClick={submit} loading={pending} disabled={!canContinue.consents}>
              {t("finish")}
            </Button>
          ) : (
            <Button type="button" onClick={() => setStep(STEPS[index + 1])} disabled={!canContinue[step]}>
              {step === "goals" && goals.length === 0 ? t("skip") : t("next")}
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
