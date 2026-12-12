import contract from "./agent-contract.json";
import type { ToolDefinition } from "./types";

/**
 * The agent contract: system prompt + tool schemas.
 *
 * `ml/` trains the model on exactly this file, so the platform and the fine-tuned
 * model always agree on tool names and arguments. Change it here, then retrain.
 * The tools are a contract only for now: each one gets its own server-side
 * handler with validation and permission checks when Pulse Agent is built.
 */
export const AGENT_CONTRACT_VERSION: string = contract.version;
export const AGENT_TOOLS: readonly ToolDefinition[] = contract.tools;

const SCHOOL_TIME_ZONE = "Asia/Almaty";

/** Builds the system prompt in the same shape the training data uses (see ml/pulse_data.py). */
export function buildSystemPrompt(now: Date, timeZone: string = SCHOOL_TIME_ZONE): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return contract.systemPrompt
    .replace("{date}", `${parts.year}-${parts.month}-${parts.day}`)
    .replace("{weekday}", parts.weekday)
    .replace("{time}", `${parts.hour}:${parts.minute}`)
    .replace("{timezone}", timeZone);
}
