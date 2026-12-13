import { getLocale } from "next-intl/server";
import { buildSnapshot } from "@/server/offline";
import { getViewer } from "@/server/session";

export const dynamic = "force-dynamic";

/** The signed-in student's offline data. Private, never cached by shared caches. */
export async function GET(request: Request) {
  const viewer = await getViewer();
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  if (!viewer?.profile?.onboardedAt) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  const { snapshot, etag } = await buildSnapshot(viewer as Parameters<typeof buildSnapshot>[0], await getLocale());
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ...headers, ETag: etag } });
  return Response.json(snapshot, { headers: { ...headers, ETag: etag } });
}
