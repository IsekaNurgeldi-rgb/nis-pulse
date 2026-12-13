import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Self-hosted OpenAI-compatible model (our fine-tuned Qwen on mlx_lm.server, vLLM, …).
 * Used when there is no ANTHROPIC_API_KEY. Needs AI_MODEL plus either a fixed AI_BASE_URL
 * or AI_API_KEY, with which the model host registers its current address itself
 * (POST /api/ai/endpoint, see ml/serve_site.sh).
 */
export function ownModelConfigured(): boolean {
  return Boolean(process.env.AI_MODEL && (process.env.AI_BASE_URL || process.env.AI_API_KEY));
}

let cached: { url: string | null; at: number } | null = null;

/** Base URL ending in /v1, or null when the model host has not registered yet. */
export async function ownModelBaseUrl(): Promise<string | null> {
  if (process.env.AI_BASE_URL) return process.env.AI_BASE_URL.replace(/\/+$/, "");
  if (cached && Date.now() - cached.at < 15_000) return cached.url;
  try {
    const { rows } = await db.execute<{ url: string | null }>(sql`select app.ai_endpoint() as url`);
    cached = { url: rows[0]?.url ?? null, at: Date.now() };
  } catch (e) {
    console.error("[pulse-ai] reading model endpoint failed", e instanceof Error ? e.message : e);
    cached = { url: null, at: Date.now() };
  }
  return cached.url;
}

export function forgetOwnModelBaseUrl() {
  cached = null;
}

export function ownModelHeaders(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(process.env.AI_API_KEY ? { Authorization: `Bearer ${process.env.AI_API_KEY}` } : {}),
  };
}

export function ownModelName(): string {
  return process.env.AI_MODEL ?? "default_model";
}
