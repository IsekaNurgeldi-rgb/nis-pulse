import "server-only";
import { z } from "zod";
import { readStructured, visionProvider, type VisionInput } from "./vision";

export { visionProvider as gradeVisionProvider, type VisionInput };

const Row = z.object({
  subject: z.string(),
  subject_match: z.string().nullable(),
  kind: z.enum(["sor", "soch"]),
  score: z.number(),
  max_score: z.number().nullable(),
  date: z.string().nullable(),
  title: z.string().nullable(),
  quarter: z.number().int().nullable(),
});
const Result = z.object({ grades: z.array(Row), note: z.string().nullable() });
export type VisionRow = z.infer<typeof Row>;

function prompt(subjectNames: string[], today: string) {
  return `You read a student's school grades for NIS Pulse, an app for students of Nazarbayev Intellectual Schools (Kazakhstan).
The input is a screenshot, a document or text from an e-journal, a chat or a spreadsheet. Today is ${today}.
Extract every summative result:
- kind "sor" = СОР / БЖБ / SAU (summative assessment for a unit); kind "soch" = СОЧ / ТЖБ / SAT (summative assessment for a term/quarter).
- Skip formative marks (ФО / ҚБ / FA), attendance, comments and final 2-5 marks without points.
- score and max_score are points exactly as shown ("17/20" → 17 and 20). If the maximum is not visible, max_score is null. If a cell shows a percent only, use score = percent and max_score = 100.
- subject: the subject name as written. subject_match: the exact matching name from this list, or null if none fits: ${subjectNames.join("; ")}.
- date: YYYY-MM-DD if visible (assume the current school year when the year is missing), else null. quarter: 1-4 if visible, else null. title: the unit/topic if visible, else null.
- Never guess numbers you cannot read. If nothing is readable or it is not a grade page (for example a login page), return an empty list and say why in note (in Russian, one sentence).`;
}

export type VisionResult = { ok: true; rows: VisionRow[]; note: string | null } | { ok: false; error: "not_configured" | "refused" | "rate_limited" | "unavailable" | "unsupported" };

export async function readGrades(input: VisionInput, subjectNames: string[], today: string): Promise<VisionResult> {
  const r = await readStructured(input, prompt(subjectNames, today), Result, '{"grades":[{"subject","subject_match","kind","score","max_score","date","title","quarter"}],"note":null}');
  return r.ok ? { ok: true, rows: r.data.grades.slice(0, 60), note: r.data.note } : r;
}
