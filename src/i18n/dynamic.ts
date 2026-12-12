type LooseTranslator = { (key: string): string; has: (key: string) => boolean };

/**
 * Translates a key built at runtime (for example an error code from the
 * server) and falls back to a known key when it is missing.
 */
export function translateDynamic(t: unknown, key: string, fallbackKey: string): string {
  const loose = t as LooseTranslator;
  return loose.has(key) ? loose(key) : loose(fallbackKey);
}
