import { z } from "zod";
import type { DataRegion } from "./types";

const boolish = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z.object({
  AI_PROVIDER: z.enum(["openai-compatible", "none"]).default("none"),
  /** e.g. http://127.0.0.1:8080/v1 for `mlx_lm.server`, or a vLLM server in production. */
  AI_BASE_URL: z.url().optional(),
  AI_MODEL: z.string().min(1).optional(),
  AI_API_KEY: z.string().optional(),
  AI_DATA_REGION: z.enum(["local", "kz", "foreign"]).default("local"),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  /** Qwen3.5 is a hybrid thinking model; the agent answers faster with thinking off. */
  AI_DISABLE_THINKING: boolish,
});

export type AIConfig =
  | { provider: "none" }
  | {
      provider: "openai-compatible";
      baseUrl: string;
      model: string;
      apiKey?: string;
      region: DataRegion;
      timeoutMs: number;
      disableThinking: boolean;
    };

/** Reads AI settings from the environment. Throws on a half-filled config, never guesses. */
export function readAIConfig(env: Record<string, string | undefined> = process.env): AIConfig {
  const parsed = schema.parse(env);
  if (parsed.AI_PROVIDER === "none") return { provider: "none" };
  if (!parsed.AI_BASE_URL || !parsed.AI_MODEL) {
    throw new Error("AI_PROVIDER=openai-compatible needs AI_BASE_URL and AI_MODEL");
  }
  return {
    provider: "openai-compatible",
    baseUrl: parsed.AI_BASE_URL.replace(/\/+$/, ""),
    model: parsed.AI_MODEL,
    apiKey: parsed.AI_API_KEY || undefined,
    region: parsed.AI_DATA_REGION,
    timeoutMs: parsed.AI_TIMEOUT_MS,
    disableThinking: parsed.AI_DISABLE_THINKING,
  };
}
