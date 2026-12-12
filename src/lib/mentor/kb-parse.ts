/**
 * Splits pasted programme text into knowledge-base chunks:
 *   ## Title
 *   objective: 8.2.1.3        (optional, also "цель:" / "мақсат:")
 *   text…
 * Text without headings becomes one chunk per paragraph group of ≤1500 chars.
 */
export type ParsedChunk = { title: string; objective: string | null; content: string };

export function parseKnowledge(text: string, fallbackTitle: string): ParsedChunk[] {
  const out: ParsedChunk[] = [];
  const blocks = text.replace(/\r/g, "").split(/^##\s+/m);
  const push = (title: string, body: string) => {
    let objective: string | null = null;
    const lines = body.split("\n").filter((l) => {
      const m = l.match(/^\s*(?:objective|цель|мақсат)\s*:\s*(.+)$/i);
      if (m && !objective) {
        objective = m[1].trim().slice(0, 40);
        return false;
      }
      return true;
    });
    const content = lines.join("\n").trim();
    if (!content) return;
    // Long sections are split on paragraph boundaries.
    let part = "";
    let n = 0;
    for (const para of content.split(/\n{2,}/)) {
      if ((part + "\n\n" + para).length > 1500 && part) {
        out.push({ title: n ? `${title} (${n + 1})` : title, objective, content: part.trim() });
        part = "";
        n++;
      }
      part += (part ? "\n\n" : "") + para;
    }
    if (part.trim()) out.push({ title: n ? `${title} (${n + 1})` : title, objective, content: part.trim().slice(0, 6000) });
  };
  blocks.forEach((b, i) => {
    if (i === 0 && !text.trimStart().startsWith("##")) {
      if (b.trim()) push(fallbackTitle, b);
      return;
    }
    const nl = b.indexOf("\n");
    const title = (nl === -1 ? b : b.slice(0, nl)).trim().slice(0, 300);
    push(title || fallbackTitle, nl === -1 ? "" : b.slice(nl + 1));
  });
  return out.slice(0, 200);
}
