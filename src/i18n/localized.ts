import type { LocalizedText } from "@/db/schema";
import type { Locale } from "./config";

/** Picks the text for a locale, falling back to Russian. */
export function pickLocalized(text: LocalizedText, locale: string): string {
  return text[locale as Locale] || text.ru;
}
