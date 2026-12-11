-- Rollback of 20261212110300_draft_series_context.sql. Re-runnable. The room then shows no event and no players.
begin;
drop function if exists public.draft_series_context(text);
commit;
