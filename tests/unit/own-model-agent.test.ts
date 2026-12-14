import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runTool = vi.fn(async (_ctx: unknown, name: string) => ({ ok: true, content: JSON.stringify({ tool: name, lessons: [] }) }));

vi.mock("@/db", () => ({
  withUser: async (_id: string, fn: (tx: unknown) => unknown) => {
    const chain = { from: () => chain, where: () => chain, orderBy: () => chain, limit: async () => [], then: (r: (v: unknown[]) => unknown) => r([]) };
    return fn({ select: () => chain });
  },
  db: { execute: async () => ({ rows: [{ base_url: "https://registered.trycloudflare.com/v1", token: "run-token-0123456789abcdef0123456789" }] }) },
}));
vi.mock("@/server/ai/local-helper", () => ({ localTurn: async () => ({ ok: true, text: "local", toolsUsed: [] }) }));
vi.mock("@/server/ai/tools", async (orig) => ({ ...(await orig<typeof import("@/server/ai/tools")>()), runTool }));

const ctx = { userId: "u1", classId: "c1", locale: "ru", timeZone: "Asia/Almaty", grade: 10, goals: [] };

function reply(message: object, status = 200) {
  return new Response(JSON.stringify({ choices: [{ message }] }), { status, headers: { "content-type": "application/json" } });
}

describe("registration secret", () => {
  it("accepts only the secret whose hash is configured", async () => {
    process.env.AI_REGISTER_KEY_SHA256 = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"; // sha256("test")
    vi.resetModules();
    const { registerKeyMatches } = await import("@/server/ai/own-model");
    expect(registerKeyMatches("Bearer test")).toBe(true);
    expect(registerKeyMatches("Bearer nope")).toBe(false);
    expect(registerKeyMatches(null)).toBe(false);
    delete process.env.AI_REGISTER_KEY_SHA256;
  });
});

describe("Pulse agent on our own model", () => {
  const env = { ...process.env };
  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.AI_BASE_URL;
    delete process.env.AI_MODEL;
    delete process.env.AI_API_KEY;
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
    expect(await aiConfigured()).toBe(true);
    const r = await runTurn(ctx, "conv", "Что у меня завтра?");
    expect(r).toEqual({ ok: true, text: "Завтра уроков нет.", toolsUsed: ["get_schedule"] });
    expect(calls[0].url).toBe("https://registered.trycloudflare.com/v1/chat/completions");
    expect(calls[0].auth).toBe("Bearer run-token-0123456789abcdef0123456789");
    expect(calls[0].body.model).toBe("default_model");
    expect(calls[0].body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect((calls[0].body.tools as unknown[]).length).toBeGreaterThan(3);
    expect(runTool).toHaveBeenCalledWith(ctx, "get_schedule", { from: "2026-12-14", to: "2026-12-14" });
    const toolMsg = (calls[1].body.messages as { role: string; tool_call_id?: string }[]).at(-1);
    expect(toolMsg).toMatchObject({ role: "tool", tool_call_id: "c1" });
  });

  it("falls back to the free helper when the Mac is off", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    const { runTurn } = await import("@/server/ai/agent");
    expect(await runTurn(ctx, "conv", "привет")).toEqual({ ok: true, text: "local", toolsUsed: [] });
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
    // Only the six snapshot reads before the model runs; the malformed call itself never runs.
    expect(runTool).toHaveBeenCalledTimes(6);
  });
});

describe("own model gives up quickly", () => {
  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.AI_BASE_URL;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("uses the free helper when the model only returns an empty answer", async () => {
    vi.stubGlobal("fetch", async () => reply({ content: "" }));
    const { runTurn } = await import("@/server/ai/agent");
    expect(await runTurn(ctx, "conv", "привет")).toEqual({ ok: true, text: "local", toolsUsed: [] });
  });

  it("stops calling tools and forces a text answer on the last step", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      return body.tools
        ? reply({ content: null, tool_calls: [{ id: `c${bodies.length}`, function: { name: "get_schedule", arguments: '{"from":"2026-12-14","to":"2026-12-14"}' } }] })
        : reply({ content: "Готово." });
    });
    const { runTurn } = await import("@/server/ai/agent");
    expect(await runTurn(ctx, "conv", "расписание")).toMatchObject({ ok: true, text: "Готово." });
    expect(bodies).toHaveLength(3);
    expect(bodies[2].tools).toBeUndefined();
  });
});

describe("looksDegenerate", () => {
  it("catches a phrase repeated to the token limit", async () => {
    const { looksDegenerate } = await import("@/server/ai/agent");
    expect(looksDegenerate("Так не могу. " + "Чужие оценки, дневники и настройки школы. ".repeat(20))).toBe(true);
    expect(looksDegenerate("Завтра у тебя алгебра и физика. Перед СОРом по физике повтори законы Ньютона и реши пару задач, а вечером ляг пораньше: так ты лучше запомнишь материал и спокойно напишешь работу.")).toBe(false);
  });
});

describe("own model announcements", () => {
  it("spots a promise to look something up", async () => {
    const { looksLikeAnnouncement } = await import("@/server/ai/agent");
    expect(looksLikeAnnouncement("Давайте посмотрю, что у тебя запланировано на сегодня.")).toBe(true);
    expect(looksLikeAnnouncement("Сначала посмотрю, что уже запланировано у тебя на завтра (понедельник).")).toBe(true);
    expect(looksLikeAnnouncement("Завтра у тебя физика в 08:50.")).toBe(false);
  });
  it("lists exact weekdays", async () => {
    const { calendarNote } = await import("@/server/ai/agent");
    expect(calendarNote("2026-12-14")).toContain("tomorrow 2026-12-15 = Tuesday");
  });
});

describe("own model guards", () => {
  it("catches a wrong weekday or relative day in a tool call", async () => {
    const { wrongDate } = await import("@/server/ai/agent");
    const today = "2026-12-14"; // Monday
    expect(wrongDate("добавь задачу к пятнице", today, { due_date: "2026-12-22" })).toContain("2026-12-18");
    expect(wrongDate("жұмаға презентация", today, { due_date: "2026-12-18" })).toBeNull();
    expect(wrongDate("напомни завтра в 19:00", today, { date: "2026-12-16" })).toContain("2026-12-15");
    expect(wrongDate("на следующую среду", today, { date: "2026-12-23" })).toBeNull();
    expect(wrongDate("добавь задачу", today, { due_date: "2026-12-20" })).toBeNull();
  });
  it("adds turn hints for topic explanations, grade questions and language", async () => {
    const { turnHints } = await import("@/server/ai/agent");
    const facts = [{ subject: "Физика", facts: "Физика: now 65% = grade 4. A 5 for the quarter is impossible." }, { subject: "Математика", facts: "Математика: now 90% = grade 5." }];
    expect(turnHints("просто кратко скажи что такое производная", facts).join()).toContain("Do NOT explain");
    const g = turnHints("хочу 5 за четверть по физике, сколько надо на СОЧ?", facts).join();
    expect(g).toContain("A 5 for the quarter is impossible");
    expect(g).not.toContain("Математика");
    expect(turnHints("what's my week?", facts, "en").join()).toContain("Reply in English");
    expect(turnHints("удали все мои задачи", facts).join()).toContain("confirm");
  });
  it("trims an answer cut at the token limit", async () => {
    const { trimToComplete } = await import("@/server/ai/agent");
    expect(trimToComplete("Первый пункт готов.\nВторой пункт тоже.\n3. Если сегодня СОР в среду, то завтра (четверг) —")).toBe("Первый пункт готов.\nВторой пункт тоже.");
  });
});
