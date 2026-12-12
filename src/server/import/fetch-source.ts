import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

export class SourceFetchError extends Error {}

function isPrivateAddress(ip: string) {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v === "::";
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

async function assertPublicHost(url: URL) {
  if (url.protocol !== "https:") throw new SourceFetchError("https_only");
  const host = url.hostname;
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addresses.length === 0) throw new SourceFetchError("dns_failed");
  if (addresses.some((a) => isPrivateAddress(a.address))) throw new SourceFetchError("private_address");
}

/**
 * Downloads a public HTTPS resource. Refuses private network addresses (also
 * after redirects), pages that need a login and bodies over `maxBytes`.
 */
export async function fetchPublic(rawUrl: string, opts: { accept: string; maxBytes: number; userAgent?: string }) {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SourceFetchError("bad_url");
  }
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicHost(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": opts.userAgent ?? "NIS-Pulse/1.0", Accept: opts.accept },
    }).catch((e: Error) => {
      throw new SourceFetchError(e.name === "TimeoutError" ? "timeout" : "network");
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new SourceFetchError("access_denied");
    if (!res.ok) throw new SourceFetchError(`http_${res.status}`);
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > opts.maxBytes) throw new SourceFetchError("too_large");
    const buf = await res.arrayBuffer();
    if (buf.byteLength > opts.maxBytes) throw new SourceFetchError("too_large");
    return { contentType: (res.headers.get("content-type") ?? "").toLowerCase(), bytes: new Uint8Array(buf), finalUrl: url.toString() };
  }
  throw new SourceFetchError("too_many_redirects");
}

/** Downloads a public CSV source as text (schedule import). */
export async function fetchSourceText(rawUrl: string): Promise<string> {
  const { contentType, bytes } = await fetchPublic(rawUrl, {
    accept: "text/csv,text/plain,*/*",
    maxBytes: MAX_SOURCE_BYTES,
    userAgent: "NIS-Pulse-schedule-import/1.0",
  });
  if (contentType.includes("text/html")) throw new SourceFetchError("not_csv");
  return new TextDecoder("utf-8").decode(bytes);
}
