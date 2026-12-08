-- The candidate's OWN caste: "Caste No Bar" is replaced by "Prefer Not to Disclose".
-- The PARTNER's preferred caste keeps "Caste No Bar" (any caste is fine).
-- The app reads either old value correctly, so this is safe to run before or after a deploy.
-- Run against the production database (Render). Safe to re-run (idempotent).
--
-- History: the own-caste update ran on 2 Dec 2026 (10 profiles). On 2 Dec the partner value was
-- also changed to "Prefer Not to Disclose" (12 profiles); on 8 Dec it was put back to "Caste No Bar".

UPDATE "TblProfiles"
SET "Caste" = 'Prefer Not to Disclose'
WHERE trim("Caste") = 'Caste No Bar';

UPDATE "TblProfiles"
SET "PartnerCaste" = 'Caste No Bar'
WHERE trim("PartnerCaste") = 'Prefer Not to Disclose';
