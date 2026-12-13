import "server-only";
import { googleSheetCsvUrl } from "@/lib/import/schedule-import";
import type { VisionInput } from "@/server/ai/vision";
import { fetchPublic } from "./fetch-source";

/** Turns what a student sends (file, link) into input for parsers or the AI. Nothing is stored. */
export const MAX_FILE = 4 * 1024 * 1024;
export const MAX_TEXT = 30_000;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

/** Visible text of an HTML page, without scripts and styles. */
export function htmlToText(html: string) {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(tr|p|div|li|h\d)>|<br\s*\/?>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

export async function inputFromUrl(raw: string): Promise<VisionInput> {
  const sheet = googleSheetCsvUrl(raw);
  const { contentType, bytes } = await fetchPublic(sheet ?? raw, { accept: "text/html,text/csv,text/plain,image/*,application/pdf;q=0.9,*/*;q=0.5", maxBytes: MAX_FILE });
  const type = contentType.split(";")[0].trim();
  if ((IMAGE_TYPES as readonly string[]).includes(type)) return { type: "image", mediaType: type as ImageType, data: b64(bytes) };
  if (type === "application/pdf") return { type: "pdf", data: b64(bytes) };
  const text = new TextDecoder("utf-8").decode(bytes);
  return { type: "text", text: (type.includes("html") ? htmlToText(text) : text).slice(0, MAX_TEXT) };
}

export async function inputFromFile(file: File): Promise<VisionInput | null> {
  if (file.size === 0 || file.size > MAX_FILE) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if ((IMAGE_TYPES as readonly string[]).includes(file.type)) return { type: "image", mediaType: file.type as ImageType, data: b64(bytes) };
  if (file.type === "application/pdf") return { type: "pdf", data: b64(bytes) };
  if (file.type.startsWith("text/") || /\.(csv|txt)$/i.test(file.name)) return { type: "text", text: new TextDecoder("utf-8").decode(bytes).slice(0, MAX_TEXT) };
  return null;
}

