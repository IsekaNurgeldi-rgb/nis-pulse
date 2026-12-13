import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { ownModelEndpoint, ownModelHeaders, ownModelName } from "./own-model";

const MODEL = process.env.PULSE_AI_MODEL || "claude-sonnet-5-5";

/** Claude, or a self-hosted OpenAI-compatible model (own Qwen) via AI_BASE_URL + AI_MODEL. */
export function visionProvider(): "anthropic" | "openai_compatible" | null {
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  // Image reading needs a vision-capable server; mlx_lm.server is text-only, so only a fixed AI_BASE_URL opts in.
  if (process.env.AI_BASE_URL) return "openai_compatible";
  return null;
}

export type VisionInput =
  | { type: "image"; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; data: string }
  | { type: "pdf"; data: string }
  | { type: "text"; text: string };

export type StructuredResult<T> = { ok: true; data: T } | { ok: false; error: "not_configured" | "refused" | "rate_limited" | "unavailable" | "unsupported" };

/**
 * Reads a screenshot, PDF or text into a typed object. The schema is enforced
 * (structured outputs on Claude, validation on an own model); nothing is stored.
 */
export async function readStructured<S extends z.ZodType>(input: VisionInput, prompt: string, schema: S, jsonHint: string): Promise<StructuredResult<z.infer<S>>> {
  const provider = visionProvider();
  if (!provider) return { ok: false, error: "not_configured" };
  if (provider === "openai_compatible") return readWithOpenAiCompatible(input, prompt, schema, jsonHint);
  const client = new Anthropic({ maxRetries: 2, timeout: 90_000 });
  const content: Anthropic.ContentBlockParam[] = [];
  if (input.type === "image") content.push({ type: "image", source: { type: "base64", media_type: input.mediaType, data: input.data } });
  else if (input.type === "pdf") content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: input.data } });
  else content.push({ type: "text", text: `<input>\n${input.text}\n</input>` });
  content.push({ type: "text", text: prompt });
  try {
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: "low", format: zodOutputFormat(schema) },
      messages: [{ role: "user", content }],
    });
    if (res.stop_reason === "refusal") return { ok: false, error: "refused" };
    if (!res.parsed_output) return { ok: false, error: "unavailable" };
    return { ok: true, data: res.parsed_output as z.infer<S> };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "rate_limited" };
    console.error("[pulse-ai] reading failed", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return { ok: false, error: "unavailable" };
  }
}

async function readWithOpenAiCompatible<S extends z.ZodType>(input: VisionInput, prompt: string, schema: S, jsonHint: string): Promise<StructuredResult<z.infer<S>>> {
  if (input.type === "pdf") return { ok: false, error: "unsupported" };
  const userContent =
    input.type === "image"
      ? [
          { type: "image_url", image_url: { url: `data:${input.mediaType};base64,${input.data}` } },
          { type: "text", text: prompt },
        ]
      : [{ type: "text", text: `<input>\n${input.text}\n</input>\n\n${prompt}` }];
  const endpoint = await ownModelEndpoint();
  if (!endpoint) return { ok: false, error: "unavailable" };
  try {
    const res = await fetch(`${endpoint.baseUrl}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(120_000),
      headers: ownModelHeaders(endpoint),
      body: JSON.stringify({
        model: ownModelName(),
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `Answer with JSON only, shaped like ${jsonHint}` },
          { role: "user", content: userContent },
        ],
      }),
    });
    if (res.status === 429) return { ok: false, error: "rate_limited" };
    if (!res.ok) return { ok: false, error: res.status === 400 && input.type === "image" ? "unsupported" : "unavailable" };
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = body.choices?.[0]?.message?.content ?? "";
    const parsed = schema.safeParse(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)));
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, error: "unavailable" };
  } catch (e) {
    console.error("[pulse-ai] own-model reading failed", e instanceof Error ? e.message : e);
    return { ok: false, error: "unavailable" };
  }
}
