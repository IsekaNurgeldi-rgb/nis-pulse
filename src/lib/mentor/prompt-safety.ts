/**
 * Text from the knowledge base, materials or the student goes into prompts as
 * data. This strips markup that could fake our own delimiters, collapses
 * control characters and caps the length.
 */
export function promptSafe(text: string, max = 2000): string {
  return text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/<\/?\s*(knowledge_base|doc|system|instructions?|assistant|user|tool[_a-z]*)\b[^>]*>/gi, " ")
    .replace(/"/g, "'")
    .slice(0, max)
    .trim();
}
