-- Rollback of 20261210170000_unplanned_team_sessions.sql (sessions d'équipe non planifiées).
-- Re-runnable. Lost: the unplanned team sessions themselves (deleted with their games, reviews and feedback, by
-- cascade), since without the flag they would read as planned sessions whose slot was deleted. The players' own
-- sessions and games stay on their PCs (the app shows them as solo sessions again). Planned sessions are untouched.
begin;

drop function if exists public.revert_unplanned_team_session(uuid);
drop function if exists public.end_unplanned_team_session(uuid);
drop function if exists public.create_unplanned_team_session(uuid, text, text[], timestamptz, timestamptz, boolean);
drop function if exists private.can_manage_unplanned(uuid, uuid);
drop function if exists private.played_unplanned_game(uuid, text[], uuid, uuid);

do $rb$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'team_sessions' and column_name = 'unplanned') then
    execute 'delete from public.team_sessions where unplanned';
  end if;
end;
$rb$;

drop index if exists public.team_sessions_unplanned_idx;
drop index if exists public.team_sessions_unplanned_creator_idx;
alter table public.team_sessions drop constraint if exists team_sessions_created_by_fkey;
alter table public.team_sessions drop column if exists created_by;
alter table public.team_sessions drop column if exists unplanned;

commit;
