/**
 * NIS Connect, Mode B: reads grades the student copied or saved from the official
 * school system (СУШ / SMS) entirely in memory on their own device.
 * Nothing here talks to a network, stores data or touches the student's manual grades.
 */
import { parseGradesText, type ParsedGrade, type SubjectNames } from "@/lib/grades/parse";
import { quarterResult, type QuarterResult } from "@/lib/grades/nis";

export const MAX_JOURNAL_CHARS = 2_000_000;

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };

export function looksLikeHtml(input: string): boolean {
  return /<\s*(html|body|table|tr|td|div|span)\b/i.test(input);
}

/** Saved journal page (HTML) → text lines: one table row per line, cells separated by " | ". */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|template|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\s*(input|textarea)\b[^>]*>/gi, " ") // never read form values (a saved login page could hold them)
    .replace(/<\/\s*(td|th)\s*>/gi, " | ")
    .replace(/<\s*br\s*\/?>|<\/\s*(tr|p|div|li|h[1-6]|caption|section)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+\d?);/gi, (m, e: string) => {
      const k = e.toLowerCase();
      if (k in ENTITIES) return ENTITIES[k];
      if (k.startsWith("#x")) return String.fromCodePoint(parseInt(k.slice(2), 16) || 32);
      if (k.startsWith("#")) return String.fromCodePoint(Number(k.slice(1)) || 32);
      return m;
    })
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").replace(/^\s*\|\s*|\s*\|\s*$/g, "").trim())
    .filter((l) => l && l !== "|")
    .join("\n");
}

export type ConnectSubject = {
  key: string;
  subjectId: string | null;
  name: string;
  entries: ParsedGrade[];
  result: QuarterResult | null;
};

export type JournalRead = { entries: ParsedGrade[]; count: number };

/** Parses a pasted / saved journal into СОР/СОЧ rows. Formative marks are skipped. */
export function readJournal(input: string, refs: SubjectNames[]): JournalRead {
  const text = (looksLikeHtml(input) ? htmlToText(input) : input).slice(0, MAX_JOURNAL_CHARS);
  const entries = parseGradesText(text, refs);
  return { entries, count: entries.length };
}

/**
 * Groups rows by subject and computes the quarter result with the same deterministic
 * NIS rules as Mode A. Rows without a maximum are listed but not counted (never as 0).
 */
export function groupEntries<T extends ParsedGrade>(entries: T[], names: Map<string, string>): (Omit<ConnectSubject, "entries"> & { entries: T[]; incomplete: number })[] {
  const groups = new Map<string, Omit<ConnectSubject, "entries"> & { entries: T[]; incomplete: number }>();
  for (const g of entries) {
    const key = g.subjectId ?? `text:${g.subjectText.toLowerCase()}`;
    let s = groups.get(key);
    if (!s) {
      s = { key, subjectId: g.subjectId, name: (g.subjectId && names.get(g.subjectId)) || g.subjectText || "?", entries: [], result: null, incomplete: 0 };
      groups.set(key, s);
    }
    s.entries.push(g);
  }
  for (const s of groups.values()) {
    const full = s.entries.filter((e) => e.maxScore !== null && e.maxScore > 0 && e.score >= 0 && e.score <= e.maxScore);
    s.incomplete = s.entries.length - full.length;
    s.result = quarterResult(full.map((e) => ({ kind: e.kind, score: e.score, maxScore: e.maxScore! })));
  }
  return [...groups.values()];
}
