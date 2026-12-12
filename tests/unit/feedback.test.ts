import { describe, expect, it } from "vitest";
import { describeAgent, feedbackSchema, makePublicId, safeSection, sniffImage } from "@/lib/feedback";
import { parseKnowledge } from "@/lib/mentor/kb-parse";

describe("feedback helpers", () => {
  it("safeSection strips ids, query and odd characters", () => {
    expect(safeSection("/prepare/0193a3b2-1111-7aaa-8bbb-123456789abc?tab=1#x")).toBe("/prepare/:id");
    expect(safeSection("/home/<script>")).toBe("/home/script");
    expect(safeSection("")).toBe("/");
  });

  it("describeAgent gives short names only", () => {
    const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
    expect(describeAgent(ua)).toEqual({ browser: "Safari 18", os: "iOS 18" });
    expect(describeAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 Safari/537.36 Edg/140.0").browser).toBe("Edge 140");
  });

  it("sniffImage checks real signatures, not names", () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe("image/jpeg");
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffImage(new TextEncoder().encode("RIFF0000WEBPVP8 "))).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("GIF89a........"))).toBeNull();
  });

  it("validates reports and rejects too short or unknown categories", () => {
    const base = { category: "schedule", description: "Расписание не обновилось", tech: null, screenshot: null };
    expect(feedbackSchema.safeParse(base).success).toBe(true);
    expect(feedbackSchema.safeParse({ ...base, description: "коротко" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ ...base, category: "hack" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ ...base, screenshot: { mime: "image/svg+xml", data: "x" } }).success).toBe(false);
    const tech = { section: "/prepare/0193a3b2-1111-7aaa-8bbb-123456789abc", appVersion: "0.1.0", browser: "Chrome 140", os: "macOS", screen: "1440×900", at: new Date().toISOString() };
    const parsed = feedbackSchema.parse({ ...base, tech });
    expect(parsed.tech?.section).toBe("/prepare/:id");
  });

  it("public ids avoid confusable characters", () => {
    const id = makePublicId(new Uint8Array([0, 1, 2, 30, 31, 255]));
    expect(id).toMatch(/^NP-[2-9A-HJ-NP-Z]{6}$/);
  });
});

describe("knowledge parser", () => {
  it("splits on headings and reads the objective line", () => {
    const chunks = parseKnowledge("## Квадратные уравнения\nцель: 8.2.1.3\nФормула дискриминанта D = b² − 4ac.\n\n## Теорема Виета\nСумма корней равна −b/a.", "Алгебра");
    expect(chunks).toEqual([
      { title: "Квадратные уравнения", objective: "8.2.1.3", content: "Формула дискриминанта D = b² − 4ac." },
      { title: "Теорема Виета", objective: null, content: "Сумма корней равна −b/a." },
    ]);
  });

  it("uses the fallback title and splits long text on paragraphs", () => {
    const para = "а".repeat(900);
    const chunks = parseKnowledge(`${para}\n\n${para}`, "Конспект");
    expect(chunks.map((c) => c.title)).toEqual(["Конспект", "Конспект (2)"]);
  });
});
