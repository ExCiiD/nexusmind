-- Turns ON the daily deletion of invite attempts older than 30 days (20261211140000). On the user's go. Re-runnable.
-- Written, NOT applied. Rollback: supabase/rollback/20261211140100_rollback.sql (back to OFF).
begin;

create or replace function private.invite_attempts_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function private.invite_attempts_purge_enabled() from public, anon, authenticated;

commit;
