/**
 * "Prefer not to disclose" for caste.
 *
 * Both the candidate's own caste and the partner's preferred caste offer a "Prefer not to disclose"
 * tick box, stored as CASTE_UNDISCLOSED. Before Dec 2026 both used "Caste No Bar" (CASTE_NO_BAR);
 * that old value is read and saved as CASTE_UNDISCLOSED.
 */
export const CASTE_UNDISCLOSED = "Prefer Not to Disclose";
export const CASTE_NO_BAR = "Caste No Bar";

/** A caste value (own or partner), with the old "Caste No Bar" turned into "Prefer Not to Disclose". */
export function normalizeCaste(caste: string | null | undefined): string | null {
  if (caste == null) return null;
  return caste.trim() === CASTE_NO_BAR ? CASTE_UNDISCLOSED : caste;
}

/** True when "Prefer not to disclose" was chosen (old or new value). */
export function isCasteUndisclosed(caste: string | null | undefined): boolean {
  return caste === CASTE_UNDISCLOSED || caste === CASTE_NO_BAR;
}
