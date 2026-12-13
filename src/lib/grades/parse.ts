/**
 * Deterministic helpers for grade input: "17/20" score strings, fuzzy subject
 * names and plain-text grade lists (copied from an e-journal, a chat, a sheet).
 */
import { parseDate } from "@/lib/import/normalize";

export type ScoreParse = { score: number; maxScore: number | null };

const NUM = String.raw`(\d{1,4}(?:[.,]\d{1,2})?)`;
const SCORE_RE = new RegExp(String.raw`${NUM}\s*(?:/|\\|из|of|нен|ішінен|:)\s*${NUM}`, "i");

const num = (s: string) => Number(s.replace(",", "."));

/** "17/20", "17,5 из 20", "17 of 20" → {17, 20}; "17" → {17, null}. */
export function parseScore(raw: string): ScoreParse | null {
  const v = raw.trim();
  if (!v) return null;
  const m = v.match(new RegExp(String.raw`^${SCORE_RE.source}$`, "i"));
  if (m) return { score: num(m[1]), maxScore: num(m[2]) };
  const single = v.match(new RegExp(String.raw`^${NUM}$`));
  return single ? { score: num(single[1]), maxScore: null } : null;
}

export type SubjectNames = { id: string; code: string; aliases: string[]; names: string[] };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Short names used in school timetables (aSc exports, NIS grids) → subject code. */
const ABBREVIATIONS: Record<string, string> = {
  bio: "biology", blo: "biology", biol: "biology", phys: "physics", chem: "chemistry", geo: "geography", geog: "geography",
  wh: "world_history", hkz: "kazakhstan_history", hk: "kazakhstan_history", hok: "kazakhstan_history",
  cs: "informatics", ict: "informatics", pe: "physical_education", workout: "physical_education",
  art: "art", law: "law", math: "mathematics", maths: "mathematics", alg: "algebra", geom: "geometry",
  gp: "global_perspectives", eng: "english", "boost your english": "english", kaz: "kazakh_language",
  rus: "russian_language", "kaz lit": "kazakh_literature", "rus lit": "russian_literature",
};

/** Exact name/alias first, then a prefix match ("матем" → "Математика"), longest name wins. */
export function matchSubjectName(raw: string, subjects: SubjectNames[]): string | null {
  const v = norm(raw);
  if (v.length < 2) return null;
  const variants = (s: SubjectNames) => [s.code, ...s.aliases, ...s.names].map(norm).filter(Boolean);
  const exact = subjects.find((s) => variants(s).includes(v));
  if (exact) return exact.id;
  const abbr = ABBREVIATIONS[v] ?? ABBREVIATIONS[v.replace(/0/g, "o")];
  if (abbr) {
    const hit = subjects.find((s) => s.code === abbr);
    if (hit) return hit.id;
  }
  if (v.length < 4) return null;
  let best: { id: string; len: number } | null = null;
  for (const s of subjects) {
    for (const n of variants(s)) {
      const hit = n.startsWith(v) || (v.startsWith(n) && n.length >= 4) || v.split(" ").some((w) => w.length >= 4 && n.split(" ").some((x) => x === w));
      if (hit && (!best || n.length > best.len)) best = { id: s.id, len: n.length };
    }
  }
  return best?.id ?? null;
}

export type ParsedGrade = {
  subjectId: string | null;
  subjectText: string;
  kind: "sor" | "soch";
  score: number;
  maxScore: number | null;
  date: string | null;
  title: string | null;
};

const SOCH_RE = /(?<!\p{L})(соч|тжб|sat)(?!\p{L})|summative\s+(?:assessment\s+)?for\s+the\s+(?:term|quarter)/iu;
const SOR_RE = /(?<!\p{L})(сор|бжб|sau)(?!\p{L})|summative\s+(?:assessment\s+)?for\s+the\s+unit/iu;
const FORMATIVE_RE = /(?<!\p{L})(фо|қб|fa)(?!\p{L})|формативн|formative/iu;
const DATE_RE = /(\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./](?:\d{4}|\d{2}))/;

/**
 * Reads lines like "Математика СОР 17/20 12.11.2026" or a subject header
 * followed by "СОР 1 — 8/10" lines. Formative marks are skipped (not graded at NIS).
 */
export function parseGradesText(text: string, subjects: SubjectNames[]): ParsedGrade[] {
  const out: ParsedGrade[] = [];
  let current: { id: string | null; text: string } | null = null;
  for (const rawLine of text.split(/\r?\n|;/)) {
    const line = rawLine.replace(/\t/g, " ").trim();
    if (!line) continue;
    const score = line.match(SCORE_RE);
    const kind: "sor" | "soch" | null = SOCH_RE.test(line) ? "soch" : SOR_RE.test(line) ? "sor" : null;
    if (!score) {
      // A line without a score may name the subject for the lines below.
      const id = matchSubjectName(line.replace(SOR_RE, "").replace(SOCH_RE, ""), subjects);
      if (id) current = { id, text: line };
      continue;
    }
    if (FORMATIVE_RE.test(line) && !kind) continue;
    const dateMatch = line.match(DATE_RE);
    const rest = line
      .replace(score[0], " ")
      .replace(dateMatch?.[0] ?? "", " ")
      .replace(SOR_RE, " ")
      .replace(SOCH_RE, " ")
      .replace(/[|,–—-]/g, " ")
      .trim();
    // Try the longest leading run of words as the subject name.
    const words = rest.split(/\s+/).filter((w) => w && !/^(№?\d{1,2}|[ivx]{1,4})$/i.test(w));
    let subjectId: string | null = null;
    let subjectText = "";
    for (let n = Math.min(4, words.length); n >= 1 && !subjectId; n--) {
      const candidate = words.slice(0, n).join(" ");
      subjectId = matchSubjectName(candidate, subjects);
      if (subjectId) subjectText = candidate;
    }
    if (!subjectId && current) {
      subjectId = current.id;
      subjectText = current.text;
    }
    const title = words.slice(subjectText ? subjectText.split(" ").length : 0).join(" ").replace(/^\d+$/, "").trim();
    const s = num(score[1]);
    const m = num(score[2]);
    if (!(m > 0) || s > m) continue;
    out.push({
      subjectId,
      subjectText: subjectText || words.slice(0, 3).join(" "),
      kind: kind ?? "sor",
      score: s,
      maxScore: m,
      date: dateMatch ? parseDate(dateMatch[0]) : null,
      title: title && title.length <= 200 ? title : null,
    });
  }
  return out.slice(0, 60);
}
