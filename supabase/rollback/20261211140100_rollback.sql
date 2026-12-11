-- Rollback of 20261211140100_invite_attempts_purge_on.sql: back to OFF (the schedule stays, it does nothing).
begin;
create or replace function private.invite_attempts_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.invite_attempts_purge_enabled() from public, anon, authenticated;
commit;
