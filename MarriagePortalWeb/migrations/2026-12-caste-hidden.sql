-- The candidate always enters their caste, and chooses whether to show it on their profile.
-- "CasteHidden" = true means "Prefer not to disclose": the caste is kept for the parish
-- verification and admins, but other members do not see it.
-- The 10 profiles that chose "Prefer not to disclose" before this (their caste was stored as the
-- text 'Prefer Not to Disclose', so no caste is on file) are marked hidden; they are asked for the
-- caste the next time they edit their profile.
-- Run once against the production database (Render). Safe to re-run (idempotent).

ALTER TABLE "TblProfiles" ADD COLUMN IF NOT EXISTS "CasteHidden" boolean NOT NULL DEFAULT false;

UPDATE "TblProfiles"
SET "CasteHidden" = true
WHERE trim("Caste") IN ('Prefer Not to Disclose', 'Caste No Bar') AND "CasteHidden" = false;
