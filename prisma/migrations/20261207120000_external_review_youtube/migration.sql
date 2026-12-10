-- 07/12/2026 · Review externe d’une vidéo YouTube (Chief : « faire une review externe avec un lien URL YouTube »).
-- Additive: the YouTube link the review is about. Synced like the other columns (sync_records holds generic JSON rows,
-- and a device without this column drops it on pull), so no Supabase migration.
ALTER TABLE "ExternalReview" ADD COLUMN "youtubeUrl" TEXT;
