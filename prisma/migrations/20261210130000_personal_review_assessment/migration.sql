-- 10/12/2026 · « Faire mon propre bilan », step « Où en es-tu ? » (DECISIONS 10/12): the fundamentals linked to the
-- review's points re-scored (JSON fundamentalId → 1-10). Additive, synced with the row (sync_records, generic JSON).
ALTER TABLE "PersonalReview" ADD COLUMN "assessment" TEXT NOT NULL DEFAULT '{}';
