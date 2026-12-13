import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * SHA-256 of the secret with which the machine running our own model (ml/serve_site.sh)
 * registers its address. Only the hash is public; the secret lives on that machine.
 * AI_REGISTER_KEY_SHA256 overrides it; rotate by generating a new secret and hash.
 */
const REGISTER_KEY_SHA256 = process.env.AI_REGISTER_KEY_SHA256 || "8be05be2cff10ba457e827b3dc6525d7e8b6d9fa698ce032ee2de90df5014211";

/**
 * Self-hosted OpenAI-compatible model (our fine-tuned Qwen on mlx_lm.server, vLLM, …),
 * used when there is no ANTHROPIC_API_KEY: a fixed AI_BASE_URL (+ AI_API_KEY), or the
 * address and per-run token the model host registered itself. Until something has
 * registered, AI shows as not connected.
 */
export async function ownModelConfigured(): Promise<boolean> {
  return (await ownModelEndpoint()) !== null;
}

export function registerKeyMatches(authorization: string | null): boolean {
  if (!authorization?.startsWith("Bearer ")) return false;
  const given = createHash("sha256").update(authorization.slice(7)).digest();
  const expected = Buffer.from(REGISTER_KEY_SHA256, "hex");
  return expected.length === given.length && timingSafeEqual(given, expected);
}

type Endpoint = { baseUrl: string; token: string | null };
let cached: { value: Endpoint | null; at: number } | null = null;

/** Where the model answers now, or null when nothing is running. */
export async function ownModelEndpoint(): Promise<Endpoint | null> {
  if (process.env.AI_BASE_URL) return { baseUrl: process.env.AI_BASE_URL.replace(/\/+$/, ""), token: process.env.AI_API_KEY || null };
  if (cached && Date.now() - cached.at < 15_000) return cached.value;
  try {
    const { rows } = await db.execute<{ base_url: string; token: string }>(sql`select base_url, token from app.ai_endpoint()`);
    cached = { value: rows[0] ? { baseUrl: rows[0].base_url, token: rows[0].token } : null, at: Date.now() };
  } catch (e) {
    console.error("[pulse-ai] reading model endpoint failed", e instanceof Error ? e.message : e);
    cached = { value: null, at: Date.now() };
  }
  return cached.value;
}

export function forgetOwnModelEndpoint() {
  cached = null;
}

export function ownModelHeaders(endpoint: Endpoint): Record<string, string> {
  return { "Content-Type": "application/json", ...(endpoint.token ? { Authorization: `Bearer ${endpoint.token}` } : {}) };
}

export function ownModelName(): string {
  return process.env.AI_MODEL || "default_model";
}
