-- Profile views, for the admin Profile Dashboard ("most viewed profiles").
-- One row per profile, per viewing member, per day (UAE date): opening the same profile again on the
-- same day only bumps "ViewCount", so refreshing a page does not inflate the "viewed by" numbers.
-- Only signed-in members viewing someone else's profile are counted (not the owner, not admins).
-- Run once against the production database (Render). Safe to re-run (idempotent).

CREATE TABLE IF NOT EXISTS "TblProfileViews" (
  "ProfileId"      uuid        NOT NULL,
  "ViewerMemberId" uuid        NOT NULL,
  "ViewDate"       date        NOT NULL,
  "ViewCount"      integer     NOT NULL DEFAULT 1,
  "FirstViewedAt"  timestamptz NOT NULL DEFAULT now(),
  "LastViewedAt"   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("ProfileId", "ViewerMemberId", "ViewDate")
);

CREATE INDEX IF NOT EXISTS "IX_TblProfileViews_ViewDate" ON "TblProfileViews" ("ViewDate");
