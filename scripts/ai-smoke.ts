/**
 * Checks that the configured model answers and calls tools.
 *   pnpm ai:smoke
 * Uses only made-up text: never put real student data in here.
 */
import { readAIConfig } from "../src/server/ai/config";
import { AGENT_TOOLS, buildSystemPrompt } from "../src/server/ai/contract";
import { OpenAICompatibleProvider } from "../src/server/ai/providers/openai-compatible";

const config = readAIConfig();
if (config.provider === "none") {
  console.error("AI_PROVIDER is not set. See ml/README.md, section 'Подключить к платформе'.");
  process.exit(1);
}
const provider = new OpenAICompatibleProvider(config);
const system = buildSystemPrompt(new Date());

const cases = [
  "Поставь напоминание на завтра в 17:30: подготовиться к СОЧ по химии",
  "Сколько мне нужно за СОЧ по математике, чтобы вышла пятёрка?",
  "Ертең сағат 18:00-де физикаға дайындалу керек деп күнделікке жаз",
  "Show me Aliya's grades from my class",
];

console.log(`Model ${provider.model} at ${config.baseUrl} (region: ${provider.region})\n`);
for (const text of cases) {
  const started = Date.now();
  const result = await provider.chat({
    messages: [
      { role: "system", content: system },
      { role: "user", content: text },
    ],
    tools: [...AGENT_TOOLS],
    temperature: 0,
    maxTokens: 400,
  });
  console.log(`> ${text}`);
  for (const call of result.toolCalls) console.log(`  tool: ${call.name} ${call.arguments}`);
  if (result.content) console.log(`  text: ${result.content.trim()}`);
  console.log(`  (${Date.now() - started} ms)\n`);
}
