-- Rollback of 20261212110400_draft_series_purge_on.sql: the purge of abandoned draft series goes back OFF (the job
-- stays scheduled and returns at once). Re-runnable. Abandoned series then stay in the table until it is turned on.
begin;

create or replace function private.draft_series_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.draft_series_purge_enabled() from public, anon, authenticated;

commit;
