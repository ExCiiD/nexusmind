-- Rollback of 20261205190000_objective_rules_v7.sql. Re-runnable.
-- Puts the newest objective rules version the server accepts back to 6, as 20261203150000 set it. Summaries already
-- written in version 7 stay stored and readable; new version 7 writes are refused again (the RPC returns false, the apps
-- keep their own reading). Roll the engine back to version 6 with it, or accept that its summaries are no longer saved.
begin;

create or replace function private.max_objective_rules_version()
returns int
language sql
immutable
set search_path = ''
as $$ select 6 $$;
revoke all on function private.max_objective_rules_version() from public, anon, authenticated;

commit;
