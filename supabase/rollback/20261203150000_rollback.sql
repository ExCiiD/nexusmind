-- Rollback of 20261203150000_team_summary_minimap_writer.sql. Re-runnable.
-- Restores set_team_game_timeline_summary(uuid, jsonb) exactly as 20261119223819_analyst_draft_log_dossiers.sql wrote it
-- (author, staff and session managers only; no minimap rule, no size limit), drops the three-argument version, the
-- helpers, the trigger and the timeline_summary_by column. The apps need nothing: they call the RPC with two arguments,
-- and a refused write already returns false (they keep their own reading).
begin;

drop function if exists public.set_team_game_timeline_summary(uuid, jsonb, boolean);

create or replace function public.set_team_game_timeline_summary(p_game uuid, p_summary jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_game public.team_session_games;
  v_group uuid;
begin
  if v_uid is null then
    return false;
  end if;
  select * into v_game from public.team_session_games where id = p_game;
  if v_game.id is null then
    return false;
  end if;
  v_group := private.team_session_group(v_game.session_id);
  if not (v_game.reported_by = v_uid or private.is_group_staff(v_group, v_uid) or private.can_manage_session(v_group, v_uid)) then
    return false;
  end if;
  update public.team_session_games set timeline_summary = p_summary where id = p_game;
  return true;
end;
$$;
revoke all on function public.set_team_game_timeline_summary(uuid, jsonb) from public, anon;
grant execute on function public.set_team_game_timeline_summary(uuid, jsonb) to authenticated;

drop function if exists private.played_team_game(uuid, uuid);
drop function if exists private.max_objective_rules_version();
drop trigger if exists team_session_games_summary_by_guard on public.team_session_games;
drop function if exists private.team_session_games_summary_by_guard();
alter table public.team_session_games drop column if exists timeline_summary_by;

commit;
