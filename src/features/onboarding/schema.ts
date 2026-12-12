import { z } from "zod";
import { LOCALES } from "@/i18n/config";
import { normalizeClassLetter } from "@/lib/import/normalize";

export const CONSENT_VERSION = "2026-12-12";
export const MAX_GOALS = 5;

export const CLASS_LETTER = /^[A-ZА-ЯЁӘҒҚҢӨҰҮҺІ]{1,2}$/;

export const nameSchema = z.string().trim().min(1).max(60);
export const goalsSchema = z.array(z.string().trim().min(1).max(120)).max(MAX_GOALS);

export const schoolClassSchema = z.object({
  cityId: z.uuid(),
  schoolId: z.uuid(),
  grade: z.coerce.number().int().min(1).max(12),
  letter: z
    .string()
    .trim()
    .transform(normalizeClassLetter)
    .pipe(z.string().regex(CLASS_LETTER)),
});

export const onboardingSchema = schoolClassSchema
  .extend({
    name: nameSchema,
    uiLocale: z.enum(LOCALES),
    materialsLocale: z.enum(LOCALES),
    goals: goalsSchema,
    acceptTerms: z.literal(true),
    ageGroup: z.enum(["adult", "minor"]),
    parentalConsent: z.boolean(),
    aiConsent: z.boolean(),
  })
  .refine((v) => v.ageGroup === "adult" || v.parentalConsent, {
    path: ["parentalConsent"],
    message: "parental_consent_required",
  });

export type OnboardingInput = z.input<typeof onboardingSchema>;
export type SchoolClassInput = z.input<typeof schoolClassSchema>;
