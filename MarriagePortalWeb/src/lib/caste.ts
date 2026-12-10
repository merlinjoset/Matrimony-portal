/**
 * Caste values with a special meaning.
 *
 * - The candidate's OWN caste is always entered. Whether other members see it is a separate
 *   choice ("CasteHidden": true = "Prefer not to disclose"). Before 10 Dec 2026 "Prefer not to
 *   disclose" was stored INSTEAD of the caste, as the text "Prefer Not to Disclose" (earlier still
 *   "Caste No Bar"); those old markers are read as "no caste on file, hidden".
 * - The PARTNER's preferred caste: "Caste no bar" (stored as CASTE_NO_BAR), meaning any caste is fine.
 *   Between 2 and 8 Dec 2026 this was saved as "Prefer Not to Disclose"; that value is read and saved
 *   as CASTE_NO_BAR.
 */
export const CASTE_UNDISCLOSED = "Prefer Not to Disclose";
export const CASTE_NO_BAR = "Caste No Bar";

/** True for the old own-caste markers that were stored instead of a caste. */
export function isOldUndisclosedMarker(caste: string | null | undefined): boolean {
  const c = caste?.trim();
  return c === CASTE_UNDISCLOSED || c === CASTE_NO_BAR;
}

/** The candidate's own caste as stored: the text, or null when empty or an old marker. */
export function ownCasteValue(caste: string | null | undefined): string | null {
  const c = caste?.trim();
  return !c || isOldUndisclosedMarker(c) ? null : c;
}

/** The partner's preferred caste, with "Prefer Not to Disclose" turned back into "Caste No Bar". */
export function normalizePartnerCaste(caste: string | null | undefined): string | null {
  if (caste == null) return null;
  return caste.trim() === CASTE_UNDISCLOSED ? CASTE_NO_BAR : caste;
}

/** True when the partner preference is "Caste no bar" (also the Dec 2026 interim value). */
export function isPartnerCasteNoBar(caste: string | null | undefined): boolean {
  return caste === CASTE_NO_BAR || caste === CASTE_UNDISCLOSED;
}
