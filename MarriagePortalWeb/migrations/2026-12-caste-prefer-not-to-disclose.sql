-- "Caste No Bar" is replaced by "Prefer Not to Disclose", both for the candidate's OWN caste and for
-- the PARTNER's preferred caste. This relabels the profiles that already have the old value.
-- The app also reads the old value as "Prefer Not to Disclose", so it is safe to run before or after
-- the deploy.
-- Run once against the production database (Render). Safe to re-run (idempotent).
-- (The own-caste part was run on 2 Dec 2026: 10 profiles. The partner part: 12 profiles.)

UPDATE "TblProfiles"
SET "Caste" = 'Prefer Not to Disclose'
WHERE trim("Caste") = 'Caste No Bar';

UPDATE "TblProfiles"
SET "PartnerCaste" = 'Prefer Not to Disclose'
WHERE trim("PartnerCaste") = 'Caste No Bar';
