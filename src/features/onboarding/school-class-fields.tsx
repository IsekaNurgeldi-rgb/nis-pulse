"use client";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Field, Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { listClassLetters } from "./actions";
import { CLASS_LETTER } from "./schema";

export type CityOption = { id: string; name: string };
export type SchoolOption = { id: string; cityId: string; name: string; minGrade: number; maxGrade: number };
export type SchoolClassValue = { cityId: string; schoolId: string; grade: number | null; letter: string };

export const emptySchoolClass: SchoolClassValue = { cityId: "", schoolId: "", grade: null, letter: "" };

export function isSchoolClassComplete(v: SchoolClassValue) {
  return Boolean(v.cityId && v.schoolId && v.grade && CLASS_LETTER.test(v.letter.trim().toUpperCase()));
}

export function SchoolPicker({
  cities,
  schools,
  value,
  onChange,
}: {
  cities: CityOption[];
  schools: SchoolOption[];
  value: SchoolClassValue;
  onChange: (v: SchoolClassValue) => void;
}) {
  const t = useTranslations("schoolClass");
  const citySchools = useMemo(() => schools.filter((s) => s.cityId === value.cityId), [schools, value.cityId]);
  return (
    <div className="flex flex-col gap-5">
      <Field label={t("city")}>
        {(p) => (
          <Select
            {...p}
            value={value.cityId}
            onChange={(e) => {
              const cityId = e.target.value;
              const only = schools.filter((s) => s.cityId === cityId);
              onChange({ cityId, schoolId: only.length === 1 ? only[0].id : "", grade: null, letter: "" });
            }}
          >
            <option value="" disabled>
              {t("cityPlaceholder")}
            </option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t("school")}>
        {(p) => (
          <Select
            {...p}
            value={value.schoolId}
            disabled={!value.cityId}
            onChange={(e) => onChange({ ...value, schoolId: e.target.value, grade: null, letter: "" })}
          >
            <option value="" disabled>
              {t("schoolPlaceholder")}
            </option>
            {citySchools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </div>
  );
}

export function ClassPicker({
  schools,
  value,
  onChange,
}: {
  schools: SchoolOption[];
  value: SchoolClassValue;
  onChange: (v: SchoolClassValue) => void;
}) {
  const t = useTranslations("schoolClass");
  const school = schools.find((s) => s.id === value.schoolId);
  const grades = school ? Array.from({ length: school.maxGrade - school.minGrade + 1 }, (_, i) => school.minGrade + i) : [];
  const [letters, setLetters] = useState<{ key: string; list: string[] } | null>(null);
  const key = `${value.schoolId}:${value.grade}`;

  useEffect(() => {
    if (!value.schoolId || !value.grade) return;
    let cancelled = false;
    listClassLetters(value.schoolId, value.grade)
      .then((list) => !cancelled && setLetters({ key, list }))
      .catch(() => !cancelled && setLetters({ key, list: [] }));
    return () => {
      cancelled = true;
    };
  }, [value.schoolId, value.grade, key]);

  const existing = letters?.key === key ? letters.list : [];
  const letterInvalid = value.letter.length > 0 && !CLASS_LETTER.test(value.letter.trim().toUpperCase());

  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-text">{t("grade")}</legend>
        <div className="grid grid-cols-6 gap-2">
          {grades.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={value.grade === g}
              onClick={() => onChange({ ...value, grade: g, letter: "" })}
              className={cn(
                "h-12 rounded-field border text-[15px] font-bold transition-colors",
                value.grade === g
                  ? "border-accent bg-accent-soft text-accent-ink"
                  : "border-border bg-surface text-text hover:border-border-strong",
              )}
            >
              {g}
            </button>
          ))}
        </div>
      </fieldset>

      {value.grade && (
        <div className="flex animate-fade-up flex-col gap-3">
          {existing.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold text-text">{t("existingClasses")}</p>
              <div className="flex flex-wrap gap-2">
                {existing.map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={value.letter === l}
                    onClick={() => onChange({ ...value, letter: l })}
                    className={cn(
                      "h-10 min-w-14 rounded-field border px-3 text-[15px] font-bold transition-colors",
                      value.letter === l
                        ? "border-accent bg-accent-soft text-accent-ink"
                        : "border-border bg-surface text-text hover:border-border-strong",
                    )}
                  >
                    {value.grade}
                    {l}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Field
            label={existing.length > 0 ? t("letterOther") : t("letter")}
            hint={t("letterHint")}
            error={letterInvalid ? t("letterInvalid") : undefined}
          >
            {(p) => (
              <Input
                {...p}
                value={value.letter}
                maxLength={2}
                autoCapitalize="characters"
                autoComplete="off"
                className="w-28 text-center text-lg font-bold uppercase"
                onChange={(e) => onChange({ ...value, letter: e.target.value.toUpperCase() })}
              />
            )}
          </Field>
        </div>
      )}
    </div>
  );
}
