-- Rollback of 20261212150000_draft_record_roster.sql: record_draft_series goes back to the version of 20261212130200 (no
-- roster_count). Run the file 20261212130200_draft_record.sql again to restore it. Re-runnable, nothing stored is lost.
begin;
drop function if exists public.record_draft_series(text, jsonb);
commit;
