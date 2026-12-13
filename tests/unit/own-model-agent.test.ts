import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runTool = vi.fn(async (_ctx: unknown, name: string) => ({ ok: true, content: JSON.stringify({ tool: name, lessons: [] }) }));

vi.mock("@/db", () => ({
  withUser: async (_id: string, fn: (tx: unknown) => unknown) => {
    const chain = { from: () => chain, where: () => chain, orderBy: () => chain, limit: async () => [], then: (r: (v: unknown[]) => unknown) => r([]) };
    return fn({ select: () => chain });
  },
  db: { execute: async () => ({ rows: [{ url: "https://registered.trycloudflare.com/v1" }] }) },
}));
vi.mock("@/server/ai/tools", async (orig) => ({ ...(await orig<typeof import("@/server/ai/tools")>()), runTool }));

const ctx = { userId: "u1", classId: "c1", locale: "ru", timeZone: "Asia/Almaty", grade: 10, goals: [] };

function reply(message: object, status = 200) {
  return new Response(JSON.stringify({ choices: [{ message }] }), { status, headers: { "content-type": "application/json" } });
}

describe("Pulse agent on our own model", () => {
  const env = { ...process.env };
  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.AI_BASE_URL;
    process.env.AI_MODEL = "default_model";
    process.env.AI_API_KEY = "0123456789abcdef0123456789abcdef";
    runTool.mockClear();
  });
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
  });

  it("runs the tool loop against the registered address with the secret", async () => {
    const calls: { url: string; body: Record<string, unknown>; auth: string | null }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get("authorization") });
      return calls.length === 1
        ? reply({ content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "get_schedule", arguments: '{"from":"2026-12-14","to":"2026-12-14"}' } }] })
        : reply({ content: "Завтра уроков нет." });
    });
    const { aiConfigured, runTurn } = await import("@/server/ai/agent");
    expect(aiConfigured()).toBe(true);
    const r = await runTurn(ctx, "conv", "Что у меня завтра?");
    expect(r).toEqual({ ok: true, text: "Завтра уроков нет.", toolsUsed: ["get_schedule"] });
    expect(calls[0].url).toBe("https://registered.trycloudflare.com/v1/chat/completions");
    expect(calls[0].auth).toBe("Bearer 0123456789abcdef0123456789abcdef");
    expect(calls[0].body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect((calls[0].body.tools as unknown[]).length).toBeGreaterThan(3);
    expect(runTool).toHaveBeenCalledWith(ctx, "get_schedule", { from: "2026-12-14", to: "2026-12-14" });
    const toolMsg = (calls[1].body.messages as { role: string; tool_call_id?: string }[]).at(-1);
    expect(toolMsg).toMatchObject({ role: "tool", tool_call_id: "c1" });
  });

  it("reports the model as unavailable when the Mac is off", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    const { runTurn } = await import("@/server/ai/agent");
    expect(await runTurn(ctx, "conv", "привет")).toEqual({ ok: false, error: "unavailable" });
  });

  it("does not run a tool on malformed arguments", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async () =>
      ++n === 1
        ? reply({ content: null, tool_calls: [{ id: "c1", function: { name: "get_schedule", arguments: "{not json" } }] })
        : reply({ content: "Не получилось прочитать расписание." }),
    );
    const { runTurn } = await import("@/server/ai/agent");
    const r = await runTurn(ctx, "conv", "расписание");
    expect(r.ok).toBe(true);
    expect(runTool).not.toHaveBeenCalled();
  });
});
