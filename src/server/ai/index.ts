import "server-only";
import { readAIConfig, type AIConfig } from "./config";
import { OpenAICompatibleProvider } from "./providers/openai-compatible";
import type { AIProvider } from "./types";

export * from "./types";
export { AGENT_TOOLS, AGENT_CONTRACT_VERSION, buildSystemPrompt } from "./contract";
export { mayUsePersonalContext } from "./privacy";

export function createAIProvider(config: AIConfig): AIProvider | null {
  switch (config.provider) {
    case "none":
      return null;
    case "openai-compatible":
      return new OpenAICompatibleProvider(config);
  }
}

let cached: AIProvider | null | undefined;

/**
 * The configured model, or null when AI is not set up. Callers must then show an honest
 * "AI is not connected" state instead of a fake answer.
 */
export function getAIProvider(): AIProvider | null {
  if (cached === undefined) cached = createAIProvider(readAIConfig());
  return cached;
}
