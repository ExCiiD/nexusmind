-- Rollback of 20261211100300_group_link_unconfirmed_purge_on.sql: back to OFF (the schedule stays, it does nothing).
begin;
create or replace function private.group_link_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.group_link_purge_enabled() from public, anon, authenticated;
commit;
