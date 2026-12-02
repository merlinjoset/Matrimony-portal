/**
 * Caste values with a special meaning.
 *
 * - A candidate who does not want to give their OWN caste ticks "Prefer not to disclose"
 *   (stored as CASTE_UNDISCLOSED).
 * - "Caste no bar" (CASTE_NO_BAR) is only for the PARTNER preference: any caste is fine.
 *
 * Profiles registered before Dec 2026 stored "Caste No Bar" as their own caste; that old value is
 * read and saved as CASTE_UNDISCLOSED.
 */
export const CASTE_UNDISCLOSED = "Prefer Not to Disclose";
export const CASTE_NO_BAR = "Caste No Bar";

/** The candidate's own caste, with the old "Caste No Bar" value turned into "Prefer Not to Disclose". */
export function normalizeOwnCaste(caste: string | null | undefined): string | null {
  if (caste == null) return null;
  return caste.trim() === CASTE_NO_BAR ? CASTE_UNDISCLOSED : caste;
}

/** True when the candidate chose not to disclose their own caste (old or new value). */
export function isCasteUndisclosed(caste: string | null | undefined): boolean {
  return caste === CASTE_UNDISCLOSED || caste === CASTE_NO_BAR;
}
