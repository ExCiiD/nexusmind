-- 10/12/2026 · DECISIONS 10/12 « Réévaluation des fondamentaux »: an assessment written by a personal review's
-- « Où en es-tu ? » (a few fundamentals re-scored, the rest carried over) is partial. Only a full one resets the
-- reminder (start of a split, 6 weeks). Additive, synced with the row (sync_records, generic JSON).
ALTER TABLE "Assessment" ADD COLUMN "partial" BOOLEAN NOT NULL DEFAULT false;
