/** Consent identifier used across checkout blocks, cart attributes and Flow. */
export const CONSENT_ATTRIBUTE_KEY = "hemp_voice_consent";

const AFFIRMATIVE = new Set(["yes", "true", "1", "on", "checked"]);

/**
 * The backend only ever treats a customer as authorized when an explicitly
 * affirmative value is present. Anything else — missing, empty, "no",
 * "false", unknown strings, stale or malformed values — is NOT consent.
 */
export function isAffirmativeConsent(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === "string") {
    return AFFIRMATIVE.has(value.trim().toLowerCase());
  }
  return false;
}
