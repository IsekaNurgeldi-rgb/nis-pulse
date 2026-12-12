import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

const MODEL = process.env.PULSE_AI_MODEL || "claude-sonnet-5-5";

/** Claude, or a self-hosted OpenAI-compatible model (own Qwen) via AI_BASE_URL + AI_MODEL. */
export function gradeVisionProvider(): "anthropic" | "openai_compatible" | null {
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.AI_BASE_URL && process.env.AI_MODEL) return "openai_compatible";
  return null;
}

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

export type VisionInput =
  | { type: "image"; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; data: string }
  | { type: "pdf"; data: string }
  | { type: "text"; text: string };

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
  const provider = gradeVisionProvider();
  if (!provider) return { ok: false, error: "not_configured" };
  if (provider === "openai_compatible") return readWithOpenAiCompatible(input, subjectNames, today);
  const client = new Anthropic({ maxRetries: 2, timeout: 90_000 });
  const content: Anthropic.ContentBlockParam[] = [];
  if (input.type === "image") content.push({ type: "image", source: { type: "base64", media_type: input.mediaType, data: input.data } });
  else if (input.type === "pdf") content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: input.data } });
  else content.push({ type: "text", text: `<input>\n${input.text}\n</input>` });
  content.push({ type: "text", text: prompt(subjectNames, today) });
  try {
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: "low", format: zodOutputFormat(Result) },
      messages: [{ role: "user", content }],
    });
    if (res.stop_reason === "refusal") return { ok: false, error: "refused" };
    const out = res.parsed_output;
    if (!out) return { ok: false, error: "unavailable" };
    return { ok: true, rows: out.grades.slice(0, 60), note: out.note };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "rate_limited" };
    console.error("[pulse-ai] grade reading failed", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return { ok: false, error: "unavailable" };
  }
}

async function readWithOpenAiCompatible(input: VisionInput, subjectNames: string[], today: string): Promise<VisionResult> {
  if (input.type === "pdf") return { ok: false, error: "unsupported" };
  const userContent =
    input.type === "image"
      ? [
          { type: "image_url", image_url: { url: `data:${input.mediaType};base64,${input.data}` } },
          { type: "text", text: prompt(subjectNames, today) },
        ]
      : [{ type: "text", text: `<input>\n${input.text}\n</input>\n\n${prompt(subjectNames, today)}` }];
  try {
    const res = await fetch(`${process.env.AI_BASE_URL!.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(120_000),
      headers: { "Content-Type": "application/json", ...(process.env.AI_API_KEY ? { Authorization: `Bearer ${process.env.AI_API_KEY}` } : {}) },
      body: JSON.stringify({
        model: process.env.AI_MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: 'Answer with JSON only: {"grades":[{"subject","subject_match","kind","score","max_score","date","title","quarter"}],"note":null}' },
          { role: "user", content: userContent },
        ],
      }),
    });
    if (res.status === 429) return { ok: false, error: "rate_limited" };
    if (!res.ok) return { ok: false, error: res.status === 400 && input.type === "image" ? "unsupported" : "unavailable" };
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = body.choices?.[0]?.message?.content ?? "";
    const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    const parsed = Result.safeParse(JSON.parse(json));
    if (!parsed.success) return { ok: false, error: "unavailable" };
    return { ok: true, rows: parsed.data.grades.slice(0, 60), note: parsed.data.note };
  } catch (e) {
    console.error("[pulse-ai] own-model grade reading failed", e instanceof Error ? e.message : e);
    return { ok: false, error: "unavailable" };
  }
}
