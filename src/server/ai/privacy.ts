import type { DataRegion } from "./types";

export interface PersonalContextCheck {
  /** Active (not revoked) `ai_processing` consent from the consents table. */
  hasAiConsent: boolean;
  /** Separate consent for sending data abroad (Law on personal data, art. 16). */
  hasCrossBorderConsent: boolean;
  region: DataRegion;
}

/**
 * Whether a student's grades, schedule, diary or memory may be put into a prompt.
 * Without consent the agent can still answer general questions, with no personal data.
 */
export function mayUsePersonalContext(c: PersonalContextCheck): boolean {
  if (!c.hasAiConsent) return false;
  if (c.region === "foreign") return c.hasCrossBorderConsent;
  return true;
}
