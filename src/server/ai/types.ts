/**
 * Provider-neutral types for the Pulse Agent model.
 *
 * The platform talks to "a chat model with tool calling" and nothing more specific.
 * Swapping our own fine-tuned Qwen for another model (or a hosted API) is a config
 * change, not a code change.
 */

export type Role = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  name: string;
  /** Raw JSON string, exactly as the model produced it. Validate before use. */
  arguments: string;
}

export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the arguments object. */
  parameters: Record<string, unknown>;
}

export interface ChatRequest {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface ChatResult {
  content: string;
  toolCalls: ToolCall[];
  finishReason: "stop" | "length" | "tool_calls" | "other";
  usage?: { inputTokens: number; outputTokens: number };
}

export type ChatStreamEvent =
  | { type: "text"; delta: string }
  | { type: "tool_call"; call: ToolCall }
  | { type: "done"; finishReason: ChatResult["finishReason"]; usage?: ChatResult["usage"] };

/**
 * Where the model runs. It decides whether a student's personal context may be sent
 * at all: Kazakhstan's personal data law restricts cross-border transfer.
 */
export type DataRegion = "local" | "kz" | "foreign";

export interface AIProvider {
  readonly id: string;
  readonly model: string;
  readonly region: DataRegion;
  chat(request: ChatRequest): Promise<ChatResult>;
  stream(request: ChatRequest): AsyncIterable<ChatStreamEvent>;
}

export class AIProviderError extends Error {
  constructor(
    message: string,
    readonly kind: "unavailable" | "timeout" | "bad_response" | "rejected",
    readonly status?: number,
  ) {
    super(message);
    this.name = "AIProviderError";
  }
}
