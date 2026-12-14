// Dumps the exact Pulse AI system prompt and tool list for ml/probe/probe_agent.py.
// Run: pnpm tsx --conditions=react-server --env-file-if-exists=.env.local ml/probe/dump.ts
import { writeFileSync } from "node:fs";
import { systemPrompt, MENTOR_MODES } from "@/server/ai/agent";
import { toolDefinitions } from "@/server/ai/tools";

const ctx = { userId: "x", classId: "c", locale: "ru", timeZone: "Asia/Almaty", grade: 10, goals: ["5 по физике"], personalization: true };
const prompts = Object.fromEntries(MENTOR_MODES.filter((m) => ["chat", "plan", "focus", "check"].includes(m)).map((m) => [m, systemPrompt(ctx, m, false)]));
const tools = toolDefinitions.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
writeFileSync("ml/probe/agent-fixture.json", JSON.stringify({ prompts, tools }, null, 1));
console.log("tools:", tools.length);
