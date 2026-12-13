import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { PracticeQuestion } from "@/db/schema/prepare";
import { knowledgeContext, type KnowledgeHit } from "@/server/knowledge";
import { promptSafe } from "@/lib/mentor/prompt-safety";
import { anthropicConfigured } from "./agent";

const MODEL = process.env.PULSE_AI_MODEL || "claude-sonnet-5-5";

const QuestionSchema = z.object({
  kind: z.enum(["choice", "numeric", "open"]),
  topic: z.string(),
  prompt: z.string(),
  options: z.array(z.string()),
  correct_option: z.number().int(),
  numeric_answer: z.number().nullable(),
  tolerance: z.number(),
  sample_answer: z.string(),
  explanation: z.string(),
});
const WorkSchema = z.object({ questions: z.array(QuestionSchema) });

const LANG: Record<string, string> = { ru: "Russian", kk: "Kazakh", en: "English" };
const MODE_TEXT = {
  diagnostic: "a short diagnostic test (6 questions, mixed difficulty, one or two per topic) to find knowledge gaps",
  practice: "practice work (8 questions, from easier to harder, focused on the weak topics if given)",
  mock: `a mock assessment in the style of an NIS summative assessment (10 questions incl. 2 open/extended-response tasks)`,
} as const;

export type GenerateResult = { ok: true; questions: PracticeQuestion[] } | { ok: false; error: "not_configured" | "refused" | "unavailable" | "rate_limited" };

/** Generates questions with structured outputs; drops malformed items rather than trusting them. */
export async function generatePractice(opts: {
  mode: keyof typeof MODE_TEXT;
  subject: string;
  grade: number | null;
  kind: "sor" | "soch" | null;
  topics: string[];
  weakTopics: string[];
  locale: string;
  knowledge?: KnowledgeHit[];
}): Promise<GenerateResult> {
  // Test generation needs a large model; our own small model is not used for it.
  if (!anthropicConfigured()) return { ok: false, error: "not_configured" };
  const client = new Anthropic({ maxRetries: 2, timeout: 90_000 });
  const prompt = `Create ${MODE_TEXT[opts.mode]} for a student of Nazarbayev Intellectual School (Kazakhstan)${opts.grade ? `, grade ${opts.grade}` : ""}.
Subject: ${opts.subject}.${opts.kind ? ` It prepares for a ${opts.kind === "sor" ? "СОР (summative assessment for a unit)" : "СОЧ (summative assessment for a term)"}.` : ""}
Topics: ${opts.topics.length ? opts.topics.map((t) => promptSafe(t, 200)).join("; ") : "the main topics of the current term for this grade"}.
${opts.weakTopics.length ? `Weak topics to emphasise: ${opts.weakTopics.map((t) => promptSafe(t, 200)).join("; ")}.` : ""}
${opts.knowledge?.length ? `${knowledgeContext(opts.knowledge)}\nBase the questions on this reference material where it fits; do not copy assessment tasks.` : "No programme material is available: keep to standard, well-established content for this grade."}
Write everything in ${LANG[opts.locale] ?? "Russian"}.
Rules for each question:
- kind "choice": 4 options, correct_option is the 0-based index; numeric_answer null.
- kind "numeric": the answer is a single number in numeric_answer, tolerance for rounding (0 if exact); options empty, correct_option -1.
- kind "open": a short written answer or worked solution; sample_answer holds a model answer; options empty, correct_option -1, numeric_answer null.
- topic is one of the topics above. explanation explains the solution and the typical mistake in 1-3 sentences.
- Be factually correct; prefer questions you are certain about. No trick questions, no references to images.
- Write original training questions. Never reproduce real or leaked СОР/СОЧ tasks.`;
  try {
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium", format: zodOutputFormat(WorkSchema) },
      messages: [{ role: "user", content: prompt }],
    });
    if (res.stop_reason === "refusal") return { ok: false, error: "refused" };
    const raw = res.parsed_output?.questions ?? [];
    const questions: PracticeQuestion[] = [];
    for (const q of raw) {
      if (q.kind === "choice" && q.options.length >= 2 && q.correct_option >= 0 && q.correct_option < q.options.length) {
        questions.push({ kind: "choice", topic: q.topic, prompt: q.prompt, options: q.options.slice(0, 6), answer: q.correct_option, explanation: q.explanation });
      } else if (q.kind === "numeric" && q.numeric_answer !== null && Number.isFinite(q.numeric_answer)) {
        questions.push({ kind: "numeric", topic: q.topic, prompt: q.prompt, answer: q.numeric_answer, tolerance: Math.max(0, q.tolerance), explanation: q.explanation });
      } else if (q.kind === "open") {
        questions.push({ kind: "open", topic: q.topic, prompt: q.prompt, sample: q.sample_answer, explanation: q.explanation });
      }
    }
    if (questions.length === 0) return { ok: false, error: "unavailable" };
    return { ok: true, questions: questions.slice(0, 12) };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "rate_limited" };
    console.error("[pulse-ai] practice generation failed", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return { ok: false, error: "unavailable" };
  }
}
