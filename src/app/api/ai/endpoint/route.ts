import { createHash, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { forgetOwnModelBaseUrl } from "@/server/ai/own-model";

const bodySchema = z.object({ baseUrl: z.url({ protocol: /^https$/ }).max(300) });

function secretMatches(header: string | null): boolean {
  const secret = process.env.AI_API_KEY;
  if (!secret || secret.length < 24 || !header?.startsWith("Bearer ")) return false;
  const a = createHash("sha256").update(header.slice(7)).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

/**
 * The machine running our own model (a student's Mac behind a Cloudflare quick tunnel)
 * reports its current address here after every restart. Protected by AI_API_KEY,
 * the same secret the model proxy demands, so only that machine can change it.
 */
export async function POST(req: Request) {
  if (!secretMatches(req.headers.get("authorization"))) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const url = parsed.data.baseUrl.replace(/\/+$/, "");
  await db.execute(sql`select app.set_ai_endpoint(${url})`);
  forgetOwnModelBaseUrl();
  return Response.json({ ok: true });
}
