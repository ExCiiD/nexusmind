-- Rollback of 20261212130200_draft_record.sql. Re-runnable.
-- WARNING: dropping draft_log.actions deletes the exact draft order of every game the Drafter filed (the picks, bans and
-- lanes of those rows stay). Series already marked ended stay ended.
begin;
drop trigger if exists draft_log_series_guard on public.draft_log;
drop function if exists private.draft_log_series_guard();
drop function if exists public.record_draft_series(text, jsonb);
alter table public.draft_log drop constraint if exists draft_log_actions_check;
alter table public.draft_log drop column if exists actions;
drop function if exists private.is_draft_actions(jsonb, text);
commit;
