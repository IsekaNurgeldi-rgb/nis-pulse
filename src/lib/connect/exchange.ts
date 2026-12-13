/**
 * "NIS Grades Exchange v1": the open, minimal format NIS Pulse accepts from a grade
 * source (a Senim "share" button, a permitted API, or the journal bookmarklet).
 * Only subject names and СОР/СОЧ scores: no names, ИИН, logins or tokens.
 */
import { z } from "zod";
import { matchSubjectName, type ParsedGrade, type SubjectNames } from "@/lib/grades/parse";

export const EXCHANGE_MESSAGE = "nis-grades";
export const READY_MESSAGE = "nis-pulse-ready";

const entry = z.object({
  kind: z.enum(["sor", "soch"]),
  score: z.number().min(0).max(1000),
  max: z.number().gt(0).max(1000).nullable().optional(),
  date: z.iso.date().nullable().optional(),
  title: z.string().max(200).nullable().optional(),
});

export const exchangeV1 = z.object({
  version: z.literal(1),
  quarter: z.number().int().min(1).max(4).nullable().optional(),
  subjects: z
    .array(z.object({ name: z.string().min(1).max(120), entries: z.array(entry).max(60) }))
    .max(40),
});
export type ExchangeV1 = z.infer<typeof exchangeV1>;

export function exchangeToRows(payload: unknown, refs: SubjectNames[]): ParsedGrade[] | null {
  const p = exchangeV1.safeParse(payload);
  if (!p.success) return null;
  return p.data.subjects.flatMap((s) =>
    s.entries
      .filter((e) => e.max == null || e.score <= e.max)
      .map((e) => ({ subjectId: matchSubjectName(s.name, refs), subjectText: s.name, kind: e.kind, score: e.score, maxScore: e.max ?? null, date: e.date ?? null, title: e.title ?? null })),
  );
}

/** Drops anything that looks like an ИИН / long id, e-mail or phone before parsing shared text. */
export function sanitizeSharedText(text: string): string {
  return text
    .slice(0, 2_000_000)
    .replace(/\b\d{10,}\b/g, " ")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, " ")
    .replace(/\+?\d[\d\s()-]{9,}\d/g, " ");
}

/**
 * Bookmarklet the student runs on their own journal page (official system, Senim or
 * any other they are signed in to). It reads only the tables they see, opens NIS Pulse
 * and hands the text over with postMessage to that exact origin. No login, cookie or
 * request to the journal's server is made; nothing goes through the NIS Pulse server.
 */
export function bookmarkletSource(origin: string, emptyMessage: string): string {
  const O = JSON.stringify(origin);
  const M = JSON.stringify(emptyMessage);
  return (
    "javascript:(()=>{const O=" + O + ";" +
    "const t=[...document.querySelectorAll('table')].map(x=>x.innerText).join('\\n')||String(getSelection());" +
    "if(!t.trim()){alert(" + M + ");return}" +
    "const w=window.open(O+'/grades?mode=connect&receive=1','nispulse');" +
    "const h=e=>{if(e.origin===O&&e.source===w&&e.data&&e.data.type==='" + READY_MESSAGE + "'){w.postMessage({type:'" + EXCHANGE_MESSAGE + "',v:1,text:t.slice(0,2e6)},O);removeEventListener('message',h)}};" +
    "addEventListener('message',h)})()"
  );
}
