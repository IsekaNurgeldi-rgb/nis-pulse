import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { forgetOwnModelEndpoint, registerKeyMatches } from "@/server/ai/own-model";

const bodySchema = z.object({
  baseUrl: z.url({ protocol: /^https$/ }).max(300),
  token: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/),
});

/**
 * The machine running our own model (a Mac behind a Cloudflare quick tunnel) reports
 * its current address and a fresh proxy token here after every restart. Only the
 * holder of the registration secret (see own-model.ts) can change it.
 */
export async function POST(req: Request) {
  if (!registerKeyMatches(req.headers.get("authorization"))) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const url = parsed.data.baseUrl.replace(/\/+$/, "");
  await db.execute(sql`select app.set_ai_endpoint(${url}, ${parsed.data.token})`);
  forgetOwnModelEndpoint();
  return Response.json({ ok: true });
}
