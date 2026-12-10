-- Rollback of 20261207120100_wellbeing_planning_alerts_on.sql: the wellbeing alerts go back OFF (the trigger and the
-- job return at once, the job stays scheduled). Re-runnable. Open alerts stay as they are (no question, no
-- auto-cancel while off), the Planning keeps greying their events until the next migration's rollback.
begin;

create or replace function private.wellbeing_alerts_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.wellbeing_alerts_enabled() from public, anon, authenticated;

commit;
