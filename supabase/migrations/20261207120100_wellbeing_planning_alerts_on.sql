-- Turns ON the wellbeing alerts on the Planning (20261207120000_wellbeing_planning_alerts.sql): the check-in trigger
-- and the 15-min job (questions, auto-cancel of a scrim, sub needed). Apply only once the app that shows these
-- notifications (and the 0-5 scale) is out, with the privacy policy that describes them. Re-runnable. Written, NOT
-- applied. Rollback: supabase/rollback/20261207120100_rollback.sql (back to OFF).
begin;

create or replace function private.wellbeing_alerts_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function private.wellbeing_alerts_enabled() from public, anon, authenticated;

commit;
