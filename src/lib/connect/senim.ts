/**
 * SenimProvider adapter: OAuth 2.0 authorization code + PKCE as a public client, run
 * entirely in the student's browser. The student signs in on Senim's own page; NIS Pulse
 * never sees a password, ИИН or school cookie, and the NIS Pulse server never sees the
 * token or the grades. No refresh token is requested; the access token lives in memory
 * for one fetch and is dropped.
 *
 * Senim publishes no such API today (checked 2026-12-12). Every endpoint comes from
 * configuration that only Senim can provide; nothing is invented here, and the
 * provider stays off until it is configured, the NIS_CONNECT_REAL_DATA flag is set and
 * an admin enables it.
 */
import { exchangeV1, type ExchangeV1 } from "./exchange";

export type SenimConfig = { authorizeUrl: string; tokenUrl: string; gradesUrl: string; clientId: string; scope: string };

function httpsUrl(v: string | undefined): string | null {
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function senimConfigFromEnv(env: Record<string, string | undefined>): SenimConfig | null {
  const authorizeUrl = httpsUrl(env.SENIM_OAUTH_AUTHORIZE_URL);
  const tokenUrl = httpsUrl(env.SENIM_OAUTH_TOKEN_URL);
  const gradesUrl = httpsUrl(env.SENIM_GRADES_URL);
  const clientId = env.SENIM_OAUTH_CLIENT_ID?.trim();
  if (!authorizeUrl || !tokenUrl || !gradesUrl || !clientId) return null;
  return { authorizeUrl, tokenUrl, gradesUrl, clientId, scope: env.SENIM_OAUTH_SCOPE?.trim() || "grades:read" };
}

/** Origins the browser must be allowed to call (CSP connect-src). */
export function senimOrigins(cfg: SenimConfig | null): string[] {
  return cfg ? [...new Set([new URL(cfg.tokenUrl).origin, new URL(cfg.gradesUrl).origin])] : [];
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64url(a);
}

/** RFC 7636 S256 code challenge. */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(digest));
}

export function buildAuthorizeUrl(cfg: SenimConfig, redirectUri: string, state: string, challenge: string): string {
  const u = new URL(cfg.authorizeUrl);
  u.search = new URLSearchParams({
    response_type: "code",
    // The code comes back in the URL fragment, so it never reaches any server log.
    response_mode: "fragment",
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    scope: cfg.scope,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return u.toString();
}

export class SenimError extends Error {
  constructor(public reason: "expired" | "unavailable" | "invalid") {
    super(reason);
  }
}

type Fetch = typeof fetch;

/** Code → short-lived access token → grades. The token is used once and not kept. */
export async function fetchSenimGrades(cfg: SenimConfig, code: string, verifier: string, redirectUri: string, f: Fetch = fetch): Promise<ExchangeV1> {
  const tokenRes = await f(cfg.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri, client_id: cfg.clientId }),
    cache: "no-store",
    credentials: "omit",
  }).catch(() => null);
  if (!tokenRes) throw new SenimError("unavailable");
  if (tokenRes.status === 400 || tokenRes.status === 401) throw new SenimError("expired");
  if (!tokenRes.ok) throw new SenimError("unavailable");
  const token = ((await tokenRes.json().catch(() => null)) as { access_token?: unknown } | null)?.access_token;
  if (typeof token !== "string" || !token) throw new SenimError("invalid");
  const res = await f(cfg.gradesUrl, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store", credentials: "omit" }).catch(() => null);
  if (!res) throw new SenimError("unavailable");
  if (res.status === 401 || res.status === 403) throw new SenimError("expired");
  if (!res.ok) throw new SenimError("unavailable");
  const parsed = exchangeV1.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new SenimError("invalid");
  return parsed.data;
}
