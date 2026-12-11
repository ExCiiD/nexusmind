-- Turns ON the daily deletion of group-link accounts never confirmed within 24 h (20261211100200). Applied with or after
-- 20261211100000 (the group invite link), on the user's go. Re-runnable. Written, NOT applied.
-- Rollback: supabase/rollback/20261211100300_rollback.sql (back to OFF).
begin;

create or replace function private.group_link_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function private.group_link_purge_enabled() from public, anon, authenticated;

commit;
