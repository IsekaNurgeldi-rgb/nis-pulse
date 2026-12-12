import {
  AIProviderError,
  type AIProvider,
  type ChatMessage,
  type ChatRequest,
  type ChatResult,
  type ChatStreamEvent,
  type DataRegion,
  type ToolCall,
} from "../types";

export interface OpenAICompatibleOptions {
  baseUrl: string;
  model: string;
  apiKey?: string;
  region: DataRegion;
  timeoutMs: number;
  disableThinking?: boolean;
  fetch?: typeof fetch;
}

/**
 * Any server that speaks the OpenAI chat-completions protocol: `mlx_lm.server` on a Mac,
 * vLLM / SGLang / llama.cpp on a GPU server, `soup serve`, or a hosted endpoint.
 */
export class OpenAICompatibleProvider implements AIProvider {
  readonly id = "openai-compatible";
  readonly model: string;
  readonly region: DataRegion;
  private readonly opts: OpenAICompatibleOptions;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: OpenAICompatibleOptions) {
    this.opts = opts;
    this.model = opts.model;
    this.region = opts.region;
    this.fetchImpl = opts.fetch ?? fetch;
  }

  async chat(request: ChatRequest): Promise<ChatResult> {
    const res = await this.post(request, false);
    const body = (await res.json().catch(() => null)) as CompletionResponse | null;
    const choice = body?.choices?.[0];
    if (!choice?.message) throw new AIProviderError("Model returned no choices", "bad_response");
    return {
      content: stripThinking(choice.message.content ?? ""),
      toolCalls: (choice.message.tool_calls ?? []).map((c, i) => ({
        id: c.id || `call_${i}`,
        name: c.function?.name ?? "",
        arguments: c.function?.arguments ?? "{}",
      })),
      finishReason: mapFinish(choice.finish_reason),
      usage: mapUsage(body?.usage),
    };
  }

  async *stream(request: ChatRequest): AsyncIterable<ChatStreamEvent> {
    const res = await this.post(request, true);
    if (!res.body) throw new AIProviderError("Model returned an empty stream", "bad_response");

    const partial = new Map<number, { id: string; name: string; arguments: string }>();
    let finish: ChatResult["finishReason"] = "stop";
    let usage: ChatResult["usage"];

    for await (const data of sseData(res.body)) {
      if (data === "[DONE]") break;
      let chunk: CompletionChunk;
      try {
        chunk = JSON.parse(data) as CompletionChunk;
      } catch {
        throw new AIProviderError("Model sent malformed stream data", "bad_response");
      }
      usage = mapUsage(chunk.usage) ?? usage;
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      // Reasoning ("thinking") deltas are never shown to the student.
      if (choice.delta?.content) yield { type: "text", delta: choice.delta.content };
      for (const tc of choice.delta?.tool_calls ?? []) {
        const index = tc.index ?? 0;
        const cur = partial.get(index) ?? { id: "", name: "", arguments: "" };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.name += tc.function.name;
        if (tc.function?.arguments) cur.arguments += tc.function.arguments;
        partial.set(index, cur);
      }
      if (choice.finish_reason) finish = mapFinish(choice.finish_reason);
    }

    for (const [index, c] of [...partial.entries()].sort((a, b) => a[0] - b[0])) {
      const call: ToolCall = { id: c.id || `call_${index}`, name: c.name, arguments: c.arguments || "{}" };
      yield { type: "tool_call", call };
    }
    yield { type: "done", finishReason: finish, usage };
  }

  private async post(request: ChatRequest, stream: boolean): Promise<Response> {
    const timeout = AbortSignal.timeout(this.opts.timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    const body: Record<string, unknown> = {
      model: this.opts.model,
      messages: request.messages.map(toWire),
      stream,
      ...(stream ? { stream_options: { include_usage: true } } : {}),
      ...(request.tools?.length
        ? {
            tools: request.tools.map((t) => ({
              type: "function",
              function: { name: t.name, description: t.description, parameters: t.parameters },
            })),
          }
        : {}),
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
      ...(this.opts.disableThinking ? { chat_template_kwargs: { enable_thinking: false } } : {}),
    };

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.opts.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.opts.apiKey ? { authorization: `Bearer ${this.opts.apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (timeout.aborted) throw new AIProviderError("Model did not answer in time", "timeout");
      if (request.signal?.aborted) throw err;
      throw new AIProviderError("Model server is unreachable", "unavailable");
    }
    if (!res.ok) {
      // Never echo the response body: it can contain the prompt, i.e. student data.
      throw new AIProviderError(
        `Model server answered ${res.status}`,
        res.status >= 500 ? "unavailable" : "rejected",
        res.status,
      );
    }
    return res;
  }
}

function toWire(m: ChatMessage): Record<string, unknown> {
  switch (m.role) {
    case "assistant":
      return {
        role: "assistant",
        content: m.content,
        ...(m.toolCalls?.length
          ? {
              tool_calls: m.toolCalls.map((c) => ({
                id: c.id,
                type: "function",
                function: { name: c.name, arguments: c.arguments },
              })),
            }
          : {}),
      };
    case "tool":
      return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    default:
      return { role: m.role, content: m.content };
  }
}

/** Removes a leaked `<think>…</think>` block if the server does not split reasoning out. */
export function stripThinking(text: string): string {
  return text.replace(/^\s*<think>[\s\S]*?<\/think>\s*/, "");
}

function mapFinish(reason: string | null | undefined): ChatResult["finishReason"] {
  if (reason === "stop" || reason === "length" || reason === "tool_calls") return reason;
  return reason ? "other" : "stop";
}

function mapUsage(u: WireUsage | undefined | null): ChatResult["usage"] {
  if (!u) return undefined;
  return { inputTokens: u.prompt_tokens ?? 0, outputTokens: u.completion_tokens ?? 0 };
}

/** Yields the `data:` payloads of a server-sent-events stream. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncIterable<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, "");
      buffer = buffer.slice(nl + 1);
      if (line.startsWith("data:")) yield line.slice(5).trimStart();
    }
  }
  const rest = buffer.trim();
  if (rest.startsWith("data:")) yield rest.slice(5).trimStart();
}

interface WireUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
}
interface WireToolCall {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}
interface CompletionResponse {
  choices?: {
    message?: { content?: string | null; tool_calls?: WireToolCall[] };
    finish_reason?: string | null;
  }[];
  usage?: WireUsage;
}
interface CompletionChunk {
  choices?: { delta?: { content?: string | null; tool_calls?: WireToolCall[] }; finish_reason?: string | null }[];
  usage?: WireUsage | null;
}
