import { describe, expect, it } from "vitest";
import { bookmarkletSource, exchangeToRows, sanitizeSharedText } from "@/lib/connect/exchange";
import { DEFAULT_SETTINGS, providerAvailability } from "@/lib/connect/providers";
import { buildAuthorizeUrl, fetchSenimGrades, pkceChallenge, senimConfigFromEnv, senimOrigins, SenimError } from "@/lib/connect/senim";
import type { SubjectNames } from "@/lib/grades/parse";

const refs: SubjectNames[] = [{ id: "math", code: "math", aliases: [], names: ["Математика", "Математика", "Mathematics"] }];
const env = {
  SENIM_OAUTH_AUTHORIZE_URL: "https://senim.test/oauth/authorize",
  SENIM_OAUTH_TOKEN_URL: "https://api.senim.test/oauth/token",
  SENIM_GRADES_URL: "https://api.senim.test/v1/grades",
  SENIM_OAUTH_CLIENT_ID: "nis-pulse",
};

describe("Senim adapter (synthetic endpoints)", () => {
  it("needs every https endpoint, nothing is invented", () => {
    expect(senimConfigFromEnv({})).toBeNull();
    expect(senimConfigFromEnv({ ...env, SENIM_OAUTH_TOKEN_URL: "http://api.senim.test/token" })).toBeNull();
    const cfg = senimConfigFromEnv(env)!;
    expect(cfg.scope).toBe("grades:read");
    expect(senimOrigins(cfg)).toEqual(["https://api.senim.test"]);
  });

  it("computes the RFC 7636 S256 challenge", async () => {
    expect(await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("asks for the code in the fragment with PKCE", () => {
    const u = new URL(buildAuthorizeUrl(senimConfigFromEnv(env)!, "https://app.test/grades?mode=connect", "st", "ch"));
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ response_type: "code", response_mode: "fragment", code_challenge_method: "S256", code_challenge: "ch", state: "st", scope: "grades:read" });
  });

  it("exchanges the code, uses the token once, validates grades", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/token")) return new Response(JSON.stringify({ access_token: "t1", expires_in: 300 }), { status: 200 });
      return new Response(JSON.stringify({ version: 1, quarter: 2, subjects: [{ name: "Математика", entries: [{ kind: "sor", score: 17, max: 20 }] }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const data = await fetchSenimGrades(senimConfigFromEnv(env)!, "code1", "verifier1", "https://app.test/grades?mode=connect", f);
    expect(String((calls[0].init!.body as URLSearchParams).get("code_verifier"))).toBe("verifier1");
    expect((calls[1].init!.headers as Record<string, string>).Authorization).toBe("Bearer t1");
    expect(calls.every((c) => c.init?.credentials === "omit")).toBe(true);
    expect(exchangeToRows(data, refs)).toEqual([{ subjectId: "math", subjectText: "Математика", kind: "sor", score: 17, maxScore: 20, date: null, title: null }]);
  });

  it("maps refusals to expired and outages to unavailable", async () => {
    const cfg = senimConfigFromEnv(env)!;
    const status = (s: number) => (async () => new Response("{}", { status: s })) as unknown as typeof fetch;
    await expect(fetchSenimGrades(cfg, "c", "v", "r", status(400))).rejects.toMatchObject({ reason: "expired" });
    await expect(fetchSenimGrades(cfg, "c", "v", "r", status(503))).rejects.toMatchObject({ reason: "unavailable" });
    const down = (async () => { throw new Error("net"); }) as unknown as typeof fetch;
    await expect(fetchSenimGrades(cfg, "c", "v", "r", down)).rejects.toBeInstanceOf(SenimError);
  });

  it("stays awaiting permission until configured, flagged and enabled", () => {
    const on = { ...DEFAULT_SETTINGS, senimEnabled: true };
    expect(providerAvailability("senim", on, true)).toBe("awaiting_permission");
    expect(providerAvailability("senim", on, false, { senim: true })).toBe("awaiting_permission");
    expect(providerAvailability("senim", DEFAULT_SETTINGS, true, { senim: true })).toBe("awaiting_permission");
    expect(providerAvailability("senim", on, true, { senim: true })).toBe("available");
    expect(providerAvailability("official_nis", { ...on, officialEnabled: true }, true, { official_nis: true })).toBe("awaiting_permission");
  });
});

describe("shared text and bookmarklet", () => {
  it("strips ИИН, e-mails and phones", () => {
    const out = sanitizeSharedText("Ученик 080512345678 a.b@mail.kz +7 701 234 56 78\nМатематика СОР 17/20");
    expect(out).not.toMatch(/080512345678|mail\.kz|701/);
    expect(out).toContain("17/20");
  });
  it("rejects malformed exchange payloads", () => {
    expect(exchangeToRows({ version: 2, subjects: [] }, refs)).toBeNull();
    expect(exchangeToRows({ version: 1, subjects: [{ name: "X", entries: [{ kind: "sor", score: -1 }] }] }, refs)).toBeNull();
  });
  it("posts only to the NIS Pulse origin", () => {
    const src = bookmarkletSource("https://nis-pulse-kappa.vercel.app", "нет");
    expect(src.startsWith("javascript:")).toBe(true);
    expect(src).toContain('const O="https://nis-pulse-kappa.vercel.app"');
    expect(src).toContain("w.postMessage({type:'nis-grades',v:1,text:t.slice(0,2e6)},O)");
    expect(src).not.toMatch(/cookie|fetch|XMLHttpRequest|localStorage/);
  });
});
