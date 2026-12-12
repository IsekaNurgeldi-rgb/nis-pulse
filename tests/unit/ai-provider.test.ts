import { describe, expect, it } from "vitest";
import { readAIConfig } from "@/server/ai/config";
import { AGENT_TOOLS, buildSystemPrompt } from "@/server/ai/contract";
import { mayUsePersonalContext } from "@/server/ai/privacy";
import { OpenAICompatibleProvider, stripThinking } from "@/server/ai/providers/openai-compatible";
import { AIProviderError, type ChatStreamEvent } from "@/server/ai/types";

function provider(fetchImpl: typeof fetch) {
  return new OpenAICompatibleProvider({
    baseUrl: "http://model.test/v1",
    model: "default_model",
    region: "local",
    timeoutMs: 5_000,
    disableThinking: true,
    fetch: fetchImpl,
  });
}

function sse(lines: string[]): Response {
  const enc = new TextEncoder();
  // Split mid-line on purpose: real servers do not respect line boundaries.
  const text = lines.map((l) => `data: ${l}\n\n`).join("");
  const mid = Math.floor(text.length / 2);
  return new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(enc.encode(text.slice(0, mid)));
        c.enqueue(enc.encode(text.slice(mid)));
        c.close();
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}

describe("readAIConfig", () => {
  it("is off by default", () => {
    expect(readAIConfig({})).toEqual({ provider: "none" });
  });
  it("refuses a half-filled config", () => {
    expect(() => readAIConfig({ AI_PROVIDER: "openai-compatible" })).toThrow();
  });
  it("reads an mlx_lm.server config", () => {
    const c = readAIConfig({
      AI_PROVIDER: "openai-compatible",
      AI_BASE_URL: "http://127.0.0.1:8080/v1/",
      AI_MODEL: "default_model",
      AI_DISABLE_THINKING: "true",
    });
    expect(c).toMatchObject({ baseUrl: "http://127.0.0.1:8080/v1", region: "local", disableThinking: true });
  });
});

describe("OpenAICompatibleProvider", () => {
  it("sends tools and parses a tool call", async () => {
    let sent: Record<string, unknown> = {};
    const p = provider(async (_url, init) => {
      sent = JSON.parse(String(init?.body));
      return Response.json({
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                { id: "c1", type: "function", function: { name: "create_reminder", arguments: '{"title":"Химия"}' } },
              ],
            },
            finish_reason: "tool_calls",
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      });
    });
    const r = await p.chat({ messages: [{ role: "user", content: "hi" }], tools: [...AGENT_TOOLS] });
    expect(r.toolCalls).toEqual([{ id: "c1", name: "create_reminder", arguments: '{"title":"Химия"}' }]);
    expect(r.finishReason).toBe("tool_calls");
    expect(sent.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect((sent.tools as unknown[]).length).toBe(AGENT_TOOLS.length);
  });

  it("streams text and assembles tool-call fragments", async () => {
    const p = provider(async () =>
      sse([
        JSON.stringify({ choices: [{ delta: { content: "Ставлю " } }] }),
        JSON.stringify({ choices: [{ delta: { reasoning: "hidden" } }] }),
        JSON.stringify({
          choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "create_", arguments: '{"ti' } }] } }],
        }),
        JSON.stringify({
          choices: [{ delta: { tool_calls: [{ index: 0, function: { name: "reminder", arguments: 'tle":"x"}' } }] } }],
        }),
        JSON.stringify({ choices: [{ delta: {}, finish_reason: "tool_calls" }] }),
        "[DONE]",
      ]),
    );
    const events: ChatStreamEvent[] = [];
    for await (const e of p.stream({ messages: [{ role: "user", content: "hi" }] })) events.push(e);
    expect(events).toEqual([
      { type: "text", delta: "Ставлю " },
      { type: "tool_call", call: { id: "c1", name: "create_reminder", arguments: '{"title":"x"}' } },
      { type: "done", finishReason: "tool_calls", usage: undefined },
    ]);
  });

  it("does not leak the server's error body", async () => {
    const p = provider(async () => new Response("prompt: secret grades", { status: 500 }));
    const err = await p.chat({ messages: [{ role: "user", content: "hi" }] }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AIProviderError);
    expect((err as AIProviderError).kind).toBe("unavailable");
    expect((err as Error).message).not.toContain("secret");
  });

  it("reports an unreachable server", async () => {
    const p = provider(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(p.chat({ messages: [{ role: "user", content: "hi" }] })).rejects.toMatchObject({
      kind: "unavailable",
    });
  });

  it("strips a leaked thinking block", () => {
    expect(stripThinking("<think>plan</think>\nОтвет")).toBe("Ответ");
  });
});

describe("agent contract", () => {
  it("has unique snake_case tools with valid required fields", () => {
    const names = AGENT_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of AGENT_TOOLS) {
      expect(t.name).toMatch(/^[a-z]+(_[a-z]+)*$/);
      const params = t.parameters as { properties: Record<string, unknown>; required?: string[] };
      for (const r of params.required ?? []) expect(Object.keys(params.properties)).toContain(r);
    }
  });

  it("builds the prompt in school time", () => {
    const prompt = buildSystemPrompt(new Date("2026-12-12T14:09:00Z"));
    expect(prompt).toContain("Now: 2026-12-12 (Saturday), 19:09, time zone Asia/Almaty.");
    expect(prompt).not.toMatch(/\{\w+\}/);
  });
});

describe("mayUsePersonalContext", () => {
  it("needs AI consent, and cross-border consent for a foreign model", () => {
    expect(mayUsePersonalContext({ hasAiConsent: false, hasCrossBorderConsent: true, region: "local" })).toBe(false);
    expect(mayUsePersonalContext({ hasAiConsent: true, hasCrossBorderConsent: false, region: "kz" })).toBe(true);
    expect(mayUsePersonalContext({ hasAiConsent: true, hasCrossBorderConsent: false, region: "foreign" })).toBe(false);
  });
});
