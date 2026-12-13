import { describe, expect, it } from "vitest";
import { bookmarkletSource, exchangeToRows, sanitizeSharedText } from "@/lib/connect/exchange";
import { CONNECT_PROVIDER_IDS, DEFAULT_SETTINGS, providerAvailability } from "@/lib/connect/providers";
import type { SubjectNames } from "@/lib/grades/parse";

const refs: SubjectNames[] = [{ id: "math", code: "math", aliases: [], names: ["Математика", "Математика", "Mathematics"] }];

describe("shared text and bookmarklet", () => {
  it("strips ИИН, e-mails and phones", () => {
    const out = sanitizeSharedText("Ученик 080512345678 a.b@mail.kz +7 701 234 56 78\nМатематика СОР 17/20");
    expect(out).not.toMatch(/080512345678|mail\.kz|701/);
    expect(out).toContain("17/20");
  });
  it("reads and rejects exchange payloads", () => {
    expect(exchangeToRows({ version: 1, subjects: [{ name: "Математика", entries: [{ kind: "sor", score: 17, max: 20 }] }] }, refs)).toEqual([
      { subjectId: "math", subjectText: "Математика", kind: "sor", score: 17, maxScore: 20, date: null, title: null },
    ]);
    expect(exchangeToRows({ version: 2, subjects: [] }, refs)).toBeNull();
    expect(exchangeToRows({ version: 1, subjects: [{ name: "X", entries: [{ kind: "sor", score: -1 }] }] }, refs)).toBeNull();
  });
  it("posts only to the NIS Pulse origin", () => {
    const src = bookmarkletSource("https://nis-pulse-kappa.vercel.app", "нет");
    expect(src.startsWith("javascript:")).toBe(true);
    expect(src).toContain('const O="https://nis-pulse-kappa.vercel.app"');
    expect(src).not.toMatch(/cookie|fetch|XMLHttpRequest|localStorage/);
  });
});

describe("providers", () => {
  it("does not offer Senim; the official system waits for permission", () => {
    expect(CONNECT_PROVIDER_IDS).not.toContain("senim");
    expect(providerAvailability("official_nis", { ...DEFAULT_SETTINGS, officialEnabled: true }, true)).toBe("awaiting_permission");
  });
});
