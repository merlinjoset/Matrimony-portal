/**
 * Caste values with a special meaning.
 *
 * - The candidate's OWN caste: "Prefer not to disclose" (stored as CASTE_UNDISCLOSED).
 *   Before Dec 2026 this used "Caste No Bar"; that old value is read and saved as CASTE_UNDISCLOSED.
 * - The PARTNER's preferred caste: "Caste no bar" (stored as CASTE_NO_BAR), meaning any caste is fine.
 *   Between 2 and 8 Dec 2026 this was saved as "Prefer Not to Disclose"; that value is read and saved
 *   as CASTE_NO_BAR.
 */
export const CASTE_UNDISCLOSED = "Prefer Not to Disclose";
export const CASTE_NO_BAR = "Caste No Bar";

/** The candidate's own caste, with the old "Caste No Bar" turned into "Prefer Not to Disclose". */
export function normalizeOwnCaste(caste: string | null | undefined): string | null {
  if (caste == null) return null;
  return caste.trim() === CASTE_NO_BAR ? CASTE_UNDISCLOSED : caste;
}

/** The partner's preferred caste, with "Prefer Not to Disclose" turned back into "Caste No Bar". */
export function normalizePartnerCaste(caste: string | null | undefined): string | null {
  if (caste == null) return null;
  return caste.trim() === CASTE_UNDISCLOSED ? CASTE_NO_BAR : caste;
}

/** True when the candidate chose not to disclose their own caste (old or new value). */
export function isCasteUndisclosed(caste: string | null | undefined): boolean {
  return caste === CASTE_UNDISCLOSED || caste === CASTE_NO_BAR;
}

/** True when the partner preference is "Caste no bar" (also the Dec 2026 interim value). */
export function isPartnerCasteNoBar(caste: string | null | undefined): boolean {
  return caste === CASTE_NO_BAR || caste === CASTE_UNDISCLOSED;
}
