import { z } from "zod";

const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const slot = { weekday: z.coerce.number().int().min(1).max(7), period: z.coerce.number().int().min(0).max(15) };

export const personalLessonSchema = z
  .object({
    ...slot,
    subjectId: z.uuid(),
    startsAt: hm,
    endsAt: hm,
    room: z.string().trim().max(40).optional().default(""),
    /** The slot this lesson was in before editing, when it moved. */
    from: z.object(slot).nullable().optional(),
  })
  .refine((v) => v.endsAt > v.startsAt, { path: ["endsAt"], message: "end_before_start" });
export type PersonalLessonInput = z.input<typeof personalLessonSchema>;

export const personalAssessmentSchema = z.object({
  personalId: z.uuid().nullable().optional(),
  overridesId: z.uuid().nullable().optional(),
  subjectId: z.uuid(),
  kind: z.enum(["sor", "soch"]),
  date: z.iso.date(),
  startsAt: hm.nullable().optional(),
  title: z.string().trim().max(200).optional().default(""),
  quarter: z.coerce.number().int().min(1).max(4).nullable().optional(),
});
export type PersonalAssessmentInput = z.input<typeof personalAssessmentSchema>;
