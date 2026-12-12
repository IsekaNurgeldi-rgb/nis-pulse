import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withUser } from "@/db";
import { aiMemories, personalTasks } from "@/db/schema";
import { academicYearStart } from "@/lib/academic-year";
import { addDays, localDate } from "@/lib/dates";
import { getGrades } from "@/server/grades";
import { getClassSchedule } from "@/server/schedule";
import { getTasks } from "@/server/tasks";

export type ToolContext = { userId: string; classId: string | null; locale: string; timeZone: string };

const isoDate = z.iso.date();

/**
 * Pulse Agent tools. Every tool runs as the signed-in student through withUser(),
 * so RLS limits it to their own data whatever the model asks for.
 */
const TOOLS = {
  get_schedule: {
    description: "Get the student's lessons and СОР/СОЧ (summative assessments) between two dates (inclusive, YYYY-MM-DD, at most 31 days).",
    schema: z.object({ from: isoDate, to: isoDate }),
    input_schema: {
      type: "object",
      properties: { from: { type: "string", format: "date" }, to: { type: "string", format: "date" } },
      required: ["from", "to"],
      additionalProperties: false,
    },
    async run(ctx: ToolContext, input: { from: string; to: string }) {
      if (!ctx.classId) return { error: "The student has not chosen a class yet." };
      const to = input.to < input.from ? input.from : input.to > addDays(input.from, 31) ? addDays(input.from, 31) : input.to;
      const s = await getClassSchedule(ctx.userId, ctx.classId, ctx.locale, { from: input.from, to });
      return {
        weekly_lessons: s.lessons.map((l) => ({ weekday: l.weekday, period: l.period, start: l.startsAt.slice(0, 5), end: l.endsAt.slice(0, 5), subject: l.subject, room: l.room })),
        assessments: s.assessments.map((a) => ({ kind: a.kind === "sor" ? "СОР" : "СОЧ", date: a.date, start: a.startsAt?.slice(0, 5) ?? null, subject: a.subject, title: a.title, quarter: a.quarter })),
        schedule_connected: s.lessons.length > 0 || s.assessments.length > 0,
      };
    },
  },
  get_grades: {
    description: "Get the student's own entered СОР/СОЧ scores and computed quarter/year grades for this academic year (official NIS formula).",
    schema: z.object({}),
    input_schema: { type: "object", properties: {}, additionalProperties: false },
    async run(ctx: ToolContext) {
      const grades = await getGrades(ctx.userId, academicYearStart(new Date(), ctx.timeZone), ctx.locale);
      return grades.map((g) => ({
        subject: g.name,
        target: g.target,
        year_grade: g.year,
        quarters: Object.fromEntries(
          Object.entries(g.quarters).map(([q, v]) => [q, { percent: v.result?.percent ?? null, grade: v.result?.mark ?? null, entries: v.entries.map((e) => `${e.kind === "sor" ? "СОР" : "СОЧ"} ${e.score}/${e.maxScore}${e.title ? ` (${e.title})` : ""}`) }]),
        ),
      }));
    },
  },
  get_tasks: {
    description: "List the student's open homework and personal tasks with due dates.",
    schema: z.object({}),
    input_schema: { type: "object", properties: {}, additionalProperties: false },
    async run(ctx: ToolContext) {
      const tasks = await getTasks(ctx.userId, ctx.classId, ctx.locale);
      return tasks.filter((t) => !t.done).slice(0, 50).map((t) => ({ kind: t.kind, title: t.title, subject: t.subject, due: t.dueDate }));
    },
  },
  create_task: {
    description: "Create a personal task for the student. Only when the student asks for it.",
    schema: z.object({ title: z.string().trim().min(1).max(200), due_date: isoDate.nullable() }),
    input_schema: {
      type: "object",
      properties: { title: { type: "string" }, due_date: { type: ["string", "null"], format: "date" } },
      required: ["title", "due_date"],
      additionalProperties: false,
    },
    async run(ctx: ToolContext, input: { title: string; due_date: string | null }) {
      await withUser(ctx.userId, (tx) => tx.insert(personalTasks).values({ userId: ctx.userId, title: input.title, dueDate: input.due_date }));
      return { created: true };
    },
  },
  remember: {
    description: "Save a short fact about the student for future conversations (goals, preferences, weak topics). Only facts the student shared and would expect you to keep. The student can see and delete them.",
    schema: z.object({ fact: z.string().trim().min(3).max(300) }),
    input_schema: { type: "object", properties: { fact: { type: "string" } }, required: ["fact"], additionalProperties: false },
    async run(ctx: ToolContext, input: { fact: string }) {
      const count = await withUser(ctx.userId, async (tx) => {
        const rows = await tx.select({ id: aiMemories.id }).from(aiMemories).where(eq(aiMemories.userId, ctx.userId));
        if (rows.length >= 50) return -1;
        await tx.insert(aiMemories).values({ userId: ctx.userId, fact: input.fact });
        return rows.length + 1;
      });
      return count < 0 ? { error: "Memory is full (50 facts). Ask the student to delete some in Pulse AI settings." } : { saved: true };
    },
  },
  forget: {
    description: "Delete a remembered fact by its id when the student asks to forget it.",
    schema: z.object({ memory_id: z.uuid() }),
    input_schema: { type: "object", properties: { memory_id: { type: "string" } }, required: ["memory_id"], additionalProperties: false },
    async run(ctx: ToolContext, input: { memory_id: string }) {
      await withUser(ctx.userId, (tx) => tx.delete(aiMemories).where(and(eq(aiMemories.id, input.memory_id), eq(aiMemories.userId, ctx.userId))));
      return { deleted: true };
    },
  },
} as const;

export type ToolName = keyof typeof TOOLS;

export const toolDefinitions: Anthropic.Beta.BetaTool[] = Object.entries(TOOLS).map(([name, t]) => ({
  name,
  description: t.description,
  input_schema: t.input_schema as Anthropic.Beta.BetaTool.InputSchema,
  strict: true,
}));

export async function runTool(ctx: ToolContext, name: string, input: unknown): Promise<{ ok: boolean; content: string }> {
  const tool = TOOLS[name as ToolName];
  if (!tool) return { ok: false, content: `Unknown tool ${name}` };
  const parsed = tool.schema.safeParse(input);
  if (!parsed.success) return { ok: false, content: `Invalid input: ${parsed.error.issues.map((i) => i.message).join("; ")}` };
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await (tool.run as (c: ToolContext, i: any) => Promise<unknown>)(ctx, parsed.data);
    return { ok: true, content: JSON.stringify(result) };
  } catch (e) {
    console.error("[pulse-ai] tool failed", name, e);
    return { ok: false, content: "The tool failed. Tell the student you could not load this data right now." };
  }
}

export function todayContext(timeZone: string) {
  return localDate(new Date(), timeZone);
}
