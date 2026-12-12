import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import kk from "../../messages/kk.json";
import ru from "../../messages/ru.json";
import { negotiateLocale } from "@/i18n/config";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") acc[key] = v;
    else Object.assign(acc, flatten(v, key));
    return acc;
  }, {});
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]).sort();
const tags = (s: string) => [...s.matchAll(/<(\w+)>/g)].map((m) => m[1]).sort();

describe("translations", () => {
  const base = flatten(ru as Tree);
  for (const [name, messages] of [
    ["kk", kk],
    ["en", en],
  ] as const) {
    const other = flatten(messages as Tree);
    it(`${name} has exactly the same keys as ru`, () => {
      expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort());
    });
    it(`${name} keeps every placeholder and rich-text tag`, () => {
      for (const key of Object.keys(base)) {
        expect(placeholders(other[key] ?? ""), key).toEqual(placeholders(base[key]));
        expect(tags(other[key] ?? ""), key).toEqual(tags(base[key]));
      }
    });
    it(`${name} has no empty strings`, () => {
      for (const [key, value] of Object.entries(other)) expect(value.trim(), key).not.toBe("");
    });
  }
});

describe("negotiateLocale", () => {
  it("prefers the highest-ranked supported language", () => {
    expect(negotiateLocale("en-US,en;q=0.9,ru;q=0.8")).toBe("en");
    expect(negotiateLocale("de-DE,kk;q=0.7,ru;q=0.5")).toBe("kk");
  });
  it("maps the legacy kz tag to kk", () => {
    expect(negotiateLocale("kz")).toBe("kk");
  });
  it("falls back to Russian", () => {
    expect(negotiateLocale(null)).toBe("ru");
    expect(negotiateLocale("fr-FR,de;q=0.9")).toBe("ru");
  });
});
