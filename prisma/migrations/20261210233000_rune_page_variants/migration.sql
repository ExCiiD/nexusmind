-- 10/12/2026 · « Fiches matchup »: a rune page can be a matchup variant of a saved build (Chief 10/12, user feedback).
-- baseId: the build it was tweaked from (no foreign key: deleting the base keeps the variant as a build of its own).
-- opponent: the matchup it was made for (with champion and lane). Additive only, synced through sync_records.
ALTER TABLE "RunePage" ADD COLUMN "baseId" TEXT;
ALTER TABLE "RunePage" ADD COLUMN "opponent" TEXT;
