/**
 * Cleans text that came out of OCR before the grade parser reads it:
 * Latin look-alikes in Cyrillic words (COP → СОР), "O" read instead of "0"
 * next to digits (2O → 20), and table rows where score and maximum ended up
 * in separate cells ("СОР 1 | 17 | 20" → "СОР 1 17/20").
 */
const LATIN_TO_CYR: Record<string, string> = {
  A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р", T: "Т", X: "Х", Y: "У",
  a: "а", c: "с", e: "е", o: "о", p: "р", x: "х", y: "у",
};
const CYR = /[Ѐ-ӿ]/;

function fixToken(tok: string): string {
  // Assessment codes, however OCR mangled them.
  if (/^[CcСс][OoОо0][PpРр]\d?$/.test(tok)) return "СОР" + tok.slice(3);
  if (/^[CcСс][OoОо0][Ч4ч]\d?$/.test(tok)) return "СОЧ" + tok.slice(3);
  if (/^[BbВв6][ЖжK][БбБ6]\d?$/.test(tok)) return "БЖБ" + tok.slice(3);
  if (/^[TtТт][ЖжK][БбБ6]\d?$/.test(tok)) return "ТЖБ" + tok.slice(3);
  // A word that is mostly Cyrillic: Latin look-alikes are OCR noise.
  if (CYR.test(tok) && /[A-Za-z]/.test(tok)) return tok.replace(/[ABCEHKMOPTXYacepoxy]/g, (ch) => LATIN_TO_CYR[ch] ?? ch);
  return tok;
}

const KIND = String.raw`(?:СОР|СОЧ|БЖБ|ТЖБ|SAU|SAT)`;
const SPLIT_SCORE = new RegExp(String.raw`(${KIND}\s*№?\s*\d?)[\s|:.,-]+(\d{1,3}(?:[.,]\d{1,2})?)[\s|]+(\d{1,3})(?![\d/])`, "giu");

export function normalizeOcrText(raw: string): string {
  return raw
    .split(/\r?\n/)
    .map((line) => {
      let l = line
        .replace(/[‘’`´]/g, "'")
        .replace(/[⁄∕]/g, "/")
        .split(/(\s+)/)
        .map((t) => (/\s/.test(t) ? t : fixToken(t)))
        .join("");
      // O/o (Latin or Cyrillic) touching a digit is a zero: 2O → 20, O8 → 08.
      l = l.replace(/(?<=\d)[OoОо]+|[OoОо]+(?=\d)/g, (m) => "0".repeat(m.length));
      // "17 / 20" → "17/20"
      l = l.replace(/(\d)\s*\/\s*(\d)/g, "$1/$2");
      // "СОР 1 | 17 | 20" → "СОР 1 17/20" (only when the first number fits under the second).
      l = l.replace(SPLIT_SCORE, (m, kind: string, a: string, b: string) => (Number(a.replace(",", ".")) <= Number(b) && Number(b) > 0 ? `${kind} ${a}/${b}` : m));
      return l.replace(/\s*\|\s*/g, " | ").trim();
    })
    .filter(Boolean)
    .join("\n");
}
