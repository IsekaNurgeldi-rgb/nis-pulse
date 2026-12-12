import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { demoGrades } from "@/lib/connect/demo";
import { connectInsights, crossSourceDuplicates, isAlreadyManual } from "@/lib/connect/insights";
import { groupEntries, htmlToText, readJournal } from "@/lib/connect/journal";
import { DEFAULT_SETTINGS, nextState, providerAvailability, PROVIDERS } from "@/lib/connect/providers";
import type { SubjectNames } from "@/lib/grades/parse";

const refs: SubjectNames[] = [
  { id: "math", code: "math", aliases: ["математика"], names: ["Математика", "Математика", "Mathematics"] },
  { id: "phys", code: "physics", aliases: ["физика"], names: ["Физика", "Физика", "Physics"] },
];
const names = new Map([["math", "Математика"], ["phys", "Физика"]]);

describe("journal import (synthetic data)", () => {
  it("turns a saved journal table into rows and ignores scripts and form values", () => {
    const html = `<html><head><script>steal()</script></head><body>
      <form><input name="password" value="secret123"></form>
      <table><tr><th>Предмет</th><th>Тип</th><th>Балл</th></tr>
      <tr><td>Математика</td><td>СОР 1</td><td>17/20</td></tr>
      <tr><td>Физика</td><td>СОЧ</td><td>24&nbsp;/&nbsp;30</td></tr></table></body></html>`;
    const text = htmlToText(html);
    expect(text).not.toMatch(/secret123|steal/);
    const { entries } = readJournal(html, refs);
    expect(entries.map((e) => [e.subjectId, e.kind, e.score, e.maxScore])).toEqual([
      ["math", "sor", 17, 20],
      ["phys", "soch", 24, 30],
    ]);
  });

  it("uses the official NIS formula and never counts a missing maximum as zero", () => {
    const rows = [
      { subjectId: "math", subjectText: "Математика", kind: "sor" as const, score: 17, maxScore: 20, date: null, title: null },
      { subjectId: "math", subjectText: "Математика", kind: "soch" as const, score: 24, maxScore: 30, date: null, title: null },
      { subjectId: "math", subjectText: "Математика", kind: "sor" as const, score: 5, maxScore: null, date: null, title: null },
    ];
    const [g] = groupEntries(rows, names);
    // 17/20*50 + 24/30*50 = 42.5 + 40 = 82.5 → 83% → 4
    expect(g.result).toMatchObject({ percent: 83, mark: 4 });
    expect(g.incomplete).toBe(1);
  });

  it("returns nothing for text without scores", () => {
    expect(readJournal("Привет, здесь нет оценок", refs).count).toBe(0);
  });
});

describe("providers and state", () => {
  it("keeps real school sources awaiting permission whatever the switches say", () => {
    const all = { ...DEFAULT_SETTINGS, officialEnabled: true, senimEnabled: true };
    expect(PROVIDERS.official_nis.implemented).toBe(false);
    expect(providerAvailability("official_nis", all, true)).toBe("awaiting_permission");
    expect(providerAvailability("senim", all, true)).toBe("awaiting_permission");
    expect(providerAvailability("import", DEFAULT_SETTINGS, false)).toBe("available");
    expect(providerAvailability("demo", { ...DEFAULT_SETTINGS, demoEnabled: false }, false)).toBe("disabled");
    expect(providerAvailability("import", { ...DEFAULT_SETTINGS, enabled: false }, false)).toBe("disabled");
  });

  it("never reaches ready without a successful fetch, and expires", () => {
    let s = nextState("not_connected", "available", { type: "connect" }, false);
    expect(s).toBe("connecting");
    s = nextState(s, "available", { type: "success" }, false);
    expect(s).toBe("connecting");
    s = nextState(s, "available", { type: "fetch" }, false);
    s = nextState(s, "available", { type: "success" }, false);
    expect(s).toBe("ready");
    expect(nextState(s, "available", { type: "timeout" }, false)).toBe("expired");
    expect(nextState(s, "available", { type: "fail", reason: "unavailable" }, true)).toBe("unavailable");
    expect(nextState("not_connected", "available", { type: "offline" }, true)).toBe("offline");
    expect(nextState("ready", "available", { type: "offline" }, false)).toBe("ready");
    expect(nextState("ready", "disabled", { type: "fetch" }, false)).toBe("disabled");
    expect(nextState("not_connected", "awaiting_permission", { type: "connect" }, true)).toBe("awaiting_permission");
  });
});

describe("no double counting and insights", () => {
  const manual = [{ subjectId: "math", quarter: 2, kind: "sor" as const, score: 17, maxScore: 20, date: "2026-11-12" }];
  it("detects a grade that is already a manual entry", () => {
    expect(isAlreadyManual({ subjectId: "math", kind: "sor", score: 17, maxScore: 20, date: null }, 2, manual)).toBe(true);
    expect(isAlreadyManual({ subjectId: "math", kind: "sor", score: 17, maxScore: 20, date: null }, 3, manual)).toBe(false);
    expect(isAlreadyManual({ subjectId: "math", kind: "sor", score: 17, maxScore: 20, date: "2026-11-13" }, 2, manual)).toBe(false);
    expect(isAlreadyManual({ subjectId: null, kind: "sor", score: 17, maxScore: 20, date: null }, 2, manual)).toBe(false);
  });

  it("flags low and close subjects from demo data", () => {
    const demo = demoGrades([{ id: "math", name: "Математика" }, { id: "phys", name: "Физика" }]);
    const ins = connectInsights(groupEntries(demo, names));
    expect(ins.some((i) => i.key === "phys" && i.kind === "low")).toBe(true);
    expect(ins.some((i) => i.key === "phys" && i.kind === "no_soch")).toBe(true);
  });
});

describe("several sources at once", () => {
  const row = (uid: number, source: string, score: number) => ({ uid, source, subjectId: "math", subjectText: "Математика", kind: "sor" as const, score, maxScore: 10 });
  it("counts a result seen in two sources once, keeps repeats inside one source", () => {
    const dup = crossSourceDuplicates([row(1, "import", 8), row(2, "import", 8), row(3, "demo", 8), row(4, "demo", 9)]);
    expect([...dup]).toEqual([3]);
  });
  it("keeps everything when only one source is connected", () => {
    expect(crossSourceDuplicates([row(1, "import", 8), row(2, "import", 8)]).size).toBe(0);
  });
});

describe("zero retention guard", () => {
  it("Mode B code never puts grades in persistent browser storage or logs", () => {
    const files = ["src/features/grades/nis-connect.tsx", "src/lib/connect/journal.ts", "src/lib/connect/insights.ts", "src/lib/connect/providers.ts", "src/lib/connect/demo.ts", "src/lib/connect/exchange.ts", "src/lib/connect/senim.ts"];
    for (const f of files) {
      const src = readFileSync(f, "utf8")
        .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")
        // The only storage use: the OAuth state + PKCE verifier (no grades), removed on return.
        .replace(/sessionStorage\.(setItem|getItem|removeItem)\(SENIM_PKCE_KEY[^)]*\)/g, "");
      expect(src, f).not.toMatch(/localStorage|sessionStorage|indexedDB|caches\.|console\.(log|info|warn|error)/);
      // Network calls only to Senim's configured endpoints.
      if (f !== "src/lib/connect/senim.ts") expect(src, f).not.toMatch(/\bfetch\(/);
    }
  });
});
