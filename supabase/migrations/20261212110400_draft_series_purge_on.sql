-- Turns ON the purge of abandoned draft series after 7 days (20261212110100_draft_series_purge.sql), on the user's go.
-- Re-runnable. WRITTEN, NOT APPLIED. Rollback: supabase/rollback/20261212110400_rollback.sql (back to OFF).
-- The first run deletes every series still open that is older than 7 days.
begin;

create or replace function private.draft_series_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function private.draft_series_purge_enabled() from public, anon, authenticated;

commit;
