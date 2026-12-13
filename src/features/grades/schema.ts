import { z } from "zod";

export const gradeInputSchema = z
  .object({
    subjectId: z.uuid(),
    quarter: z.coerce.number().int().min(1).max(4),
    kind: z.enum(["sor", "soch"]),
    score: z.coerce.number().min(0).max(1000),
    maxScore: z.coerce.number().gt(0).max(1000),
    title: z.string().trim().max(200).optional().default(""),
    date: z.iso.date().nullable().optional(),
  })
  .refine((v) => v.score <= v.maxScore, { path: ["score"], message: "score_above_max" });

export type GradeInput = z.input<typeof gradeInputSchema>;
