"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { kbChunks, kbSources } from "@/db/schema";
import { parseKnowledge } from "@/lib/mentor/kb-parse";
import { audit } from "@/server/audit";
import { getViewer } from "@/server/session";

type Result = { ok: true; added?: number } | { ok: false; error: string };

async function adminId() {
  const v = await getViewer();
  return v?.isPlatformAdmin ? v.user.id : null;
}

const sourceSchema = z.object({
  title: z.string().trim().min(2).max(300),
  url: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(2000)]),
  publisher: z.string().trim().max(200),
  license: z.string().trim().min(5).max(500),
  language: z.enum(["ru", "kk", "en"]),
});

export async function addSource(input: z.input<typeof sourceSchema>): Promise<Result> {
  const userId = await adminId();
  if (!userId) return { ok: false, error: "forbidden" };
  const p = sourceSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  await withUser(userId, async (tx) => {
    const [row] = await tx.insert(kbSources).values({ ...p.data, url: p.data.url || null, publisher: p.data.publisher || null, createdBy: userId }).returning({ id: kbSources.id });
    await audit(tx, userId, "kb.source_add", { type: "kb_source", id: row.id }, { title: p.data.title });
  });
  revalidatePath("/admin/knowledge");
  return { ok: true };
}

const chunkSchema = z.object({
  sourceId: z.uuid(),
  subjectId: z.uuid().nullable(),
  grade: z.number().int().min(1).max(12).nullable(),
  quarter: z.number().int().min(1).max(4).nullable(),
  kind: z.enum(["program", "objective", "topic", "criterion", "descriptor", "theory", "formula", "example", "mistake"]),
  title: z.string().trim().min(1).max(300),
  text: z.string().trim().min(3).max(200_000),
  language: z.enum(["ru", "kk", "en"]),
});

export async function addChunks(input: z.input<typeof chunkSchema>): Promise<Result> {
  const userId = await adminId();
  if (!userId) return { ok: false, error: "forbidden" };
  const p = chunkSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const v = p.data;
  const parsed = parseKnowledge(v.text, v.title);
  if (!parsed.length) return { ok: false, error: "empty" };
  await withUser(userId, async (tx) => {
    await tx.insert(kbChunks).values(parsed.map((c) => ({ sourceId: v.sourceId, subjectId: v.subjectId, grade: v.grade, quarter: v.quarter, kind: v.kind, language: v.language, title: c.title, objective: c.objective, content: c.content })));
    await audit(tx, userId, "kb.chunks_add", { type: "kb_source", id: v.sourceId }, { count: parsed.length, kind: v.kind });
  });
  revalidatePath("/admin/knowledge");
  return { ok: true, added: parsed.length };
}

export async function deleteSource(id: string): Promise<Result> {
  const userId = await adminId();
  if (!userId || !z.uuid().safeParse(id).success) return { ok: false, error: "forbidden" };
  await withUser(userId, async (tx) => {
    await tx.delete(kbSources).where(eq(kbSources.id, id));
    await audit(tx, userId, "kb.source_delete", { type: "kb_source", id });
  });
  revalidatePath("/admin/knowledge");
  return { ok: true };
}
