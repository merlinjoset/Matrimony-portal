-- A candidate's OWN caste used "Caste No Bar" when they did not want to give it. That wording belongs
-- to the partner preference, so the own-caste choice is now "Prefer Not to Disclose".
-- This relabels the profiles that already have the old value. "PartnerCaste" is left as it is
-- ("Caste No Bar" stays correct there). The app also reads the old value as "Prefer Not to Disclose",
-- so it is safe to run before or after the deploy.
-- Run once against the production database (Render). Safe to re-run (idempotent).

UPDATE "TblProfiles"
SET "Caste" = 'Prefer Not to Disclose'
WHERE trim("Caste") = 'Caste No Bar';
