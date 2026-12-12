import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { asc, desc, eq } from "drizzle-orm";
import { withUser } from "@/db";
import { aiMemories, aiMessages } from "@/db/schema";
import { weekdayOf } from "@/lib/dates";
import { runTool, todayContext, toolDefinitions, type ToolContext } from "./tools";

/** Model per the architecture doc; override with PULSE_AI_MODEL (e.g. a self-hosted adapter later). */
const MODEL = process.env.PULSE_AI_MODEL || "claude-sonnet-5-5";
const MAX_STEPS = 6;
const HISTORY = 20;

export function aiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
function getClient() {
  client ??= new Anthropic({ maxRetries: 2, timeout: 60_000 });
  return client;
}

const LANG: Record<string, string> = { ru: "Russian", kk: "Kazakh", en: "English" };

function systemPrompt(ctx: ToolContext & { name: string; grade: number | null; goals: string[] }) {
  return `You are Pulse, the study assistant inside NIS Pulse, an independent app (not an official NIS service) for students of Nazarbayev Intellectual Schools in Kazakhstan.
You help one student plan, prepare for СОР (summative assessment for a unit) and СОЧ (summative assessment for a term), understand their grades, and learn.

Rules:
- Use tools to look up the student's schedule, grades and tasks instead of guessing. If data is missing, say it is not connected yet; never invent lessons, dates or scores.
- NIS grading: quarter % = СОР share × 50 + СОЧ share × 50 (СОР only when there is no СОЧ), rounded to a whole percent; 0–39 → 2, 40–64 → 3, 65–84 → 4, 85–100 → 5; year grade = mean of quarter grades, rounded. Your numbers are a guide; the school register is official.
- Explain and coach; for homework, help the student understand and do it themselves rather than handing over finished answers to copy.
- Only remember facts the student shared and would want kept. Only create tasks, diary entries or reminders when asked; use the student's local date and time, and ask only when the date or time is truly ambiguous.
- The diary is private: you only see entries the student marked as visible to you; never pressure them to share more.
- Be warm, concise and concrete. Reply in ${LANG[ctx.locale] ?? "Russian"} unless the student writes in another language. Use short paragraphs or lists; no tables wider than a phone screen.
- If the student seems in distress or unsafe, respond with care and suggest talking to a trusted adult, the school psychologist, or the free 24/7 helpline 111 (Kazakhstan).

Student: ${ctx.name}${ctx.grade ? `, grade ${ctx.grade}` : ""}.${ctx.goals.length ? ` Goals: ${ctx.goals.join("; ")}.` : ""}`;
}

export type TurnResult = { ok: true; text: string; toolsUsed: string[] } | { ok: false; error: "not_configured" | "refused" | "rate_limited" | "unavailable" };

/**
 * One assistant turn: loads recent history and memories, runs the tool loop,
 * stores nothing itself (the caller persists both messages).
 */
export async function runTurn(ctx: ToolContext & { name: string; grade: number | null; goals: string[] }, conversationId: string, userText: string): Promise<TurnResult> {
  if (!aiConfigured()) return { ok: false, error: "not_configured" };
  const { history, memories } = await withUser(ctx.userId, async (tx) => ({
    history: (await tx.select({ role: aiMessages.role, text: aiMessages.text }).from(aiMessages).where(eq(aiMessages.conversationId, conversationId)).orderBy(desc(aiMessages.createdAt)).limit(HISTORY)).reverse(),
    memories: await tx.select({ id: aiMemories.id, fact: aiMemories.fact }).from(aiMemories).where(eq(aiMemories.userId, ctx.userId)).orderBy(asc(aiMemories.createdAt)),
  }));

  const today = todayContext(ctx.timeZone);
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((m) => ({ role: m.role, content: m.text }));
  // Volatile context goes after the cached system prompt.
  const contextNote = `Today is ${today} (weekday ${weekdayOf(today)}, 1 = Monday), time zone ${ctx.timeZone}.\nRemembered facts (id: fact):\n${memories.map((m) => `- ${m.id}: ${m.fact}`).join("\n") || "- none yet"}`;
  messages.push({ role: "user", content: [{ type: "text", text: contextNote }, { type: "text", text: userText }] });

  const toolsUsed: string[] = [];
  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const response = await getClient().beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: systemPrompt(ctx), cache_control: { type: "ephemeral" } }],
        tools: toolDefinitions,
        messages,
      });
      if (response.stop_reason === "refusal") return { ok: false, error: "refused" };
      const text = response.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
      if (response.stop_reason !== "tool_use") {
        return { ok: true, text: text || "…", toolsUsed: [...new Set(toolsUsed)] };
      }
      messages.push({ role: "assistant", content: response.content });
      const calls = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      const results = await Promise.all(
        calls.map(async (c) => {
          toolsUsed.push(c.name);
          const r = await runTool(ctx, c.name, c.input);
          return { type: "tool_result" as const, tool_use_id: c.id, content: r.content, is_error: !r.ok };
        }),
      );
      messages.push({ role: "user", content: results });
    }
    return { ok: true, text: "…", toolsUsed: [...new Set(toolsUsed)] };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "rate_limited" };
    console.error("[pulse-ai] request failed", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return { ok: false, error: "unavailable" };
  }
}
