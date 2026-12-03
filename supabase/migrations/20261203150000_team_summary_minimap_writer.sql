-- 03/12 (DECISIONS « Minimap, wards et prio en contexte », Chief go 03/12; docs/moteur/RAPPORT_03-12_minimap_contexte.md § 2):
-- a team game's summary (team_session_games.timeline_summary, shared by every app of the group, desktop and web) can
-- now also be written by a member of the group who PLAYED that game, trial players included (decision 03/12: the
-- minimap may come from any of the team's players), when their desktop read the game's minimap from their own
-- recording. The video never leaves their PC: only the derived summary (figures, a few KB) is written, as the staff's
-- desktops already do.
--
-- ORDER (Cyber MW1): apply AFTER 20261202160000_member_linked_accounts.sql. played_team_game is plpgsql, so its body
-- is only checked when it runs, and it reads member_riot_accounts only when that table exists (to_regclass): applied
-- before, it still installs and works with the members' main accounts.
--
-- Rules of set_team_game_timeline_summary after this migration (Cyber review 03/12, MW2):
--   - who wrote the summary is kept (timeline_summary_by; written by this function only, never by a client);
--   - STAFF (the game's author, the group's staff, the session's managers) may write any summary, as before. Without
--     p_force they do not replace a summary read on the minimap by one read on the timeline alone, unless the new one
--     comes from a newer engine; with p_force = true they always replace (a staff screen's « recompute »);
--   - A PLAYER of the game (a member of the group, trial players included, whose server-verified puuid —
--     group_members.puuid or a linked account in member_riot_accounts, both written by verify-member-puuid only — is a
--     participant of the game's match) may write only a summary read on the minimap (players.positions = 'minimap'),
--     and only over an empty summary, a summary read on the timeline alone, or one they wrote themselves;
--   - the summary's engine version (players.objectiveRules.v) must be a whole number between 1 and
--     private.max_objective_rules_version() (the newest the server knows: OBJECTIVE_RULES_SPEC.version, kept equal by a
--     unit test); a summary claiming a newer engine is refused;
--   - a summary over 256 KB is refused (the largest in production weighs 11 KB).
-- Returns false (nothing written) when refused, as before: the apps keep their own reading.
-- Not applied anywhere yet: Cyber review, then the user's go. Rollback: supabase/rollback/20261203150000_rollback.sql.

alter table public.team_session_games
  add column if not exists timeline_summary_by uuid references auth.users (id) on delete set null;
-- Clients only update the columns granted in 20261119223819 (status, match_json, our_team_id, enemy_team_name): this
-- one is never among them. An insert may not set it either.
create or replace function private.team_session_games_summary_by_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.timeline_summary_by := null;
  return new;
end;
$$;
revoke all on function private.team_session_games_summary_by_guard() from public, anon, authenticated;
drop trigger if exists team_session_games_summary_by_guard on public.team_session_games;
create trigger team_session_games_summary_by_guard
  before insert on public.team_session_games
  for each row execute function private.team_session_games_summary_by_guard();

-- The newest engine version of the objective rules the server accepts. Bump together with OBJECTIVE_RULES_SPEC.version
-- (src/lib/microReview/objectiveRules.ts); tests/unit/summaryWriterMigration.test.ts fails when they differ.
create or replace function private.max_objective_rules_version()
returns int
language sql
immutable
set search_path = ''
as $$ select 6 $$;
revoke all on function private.max_objective_rules_version() from public, anon, authenticated;

create or replace function private.played_team_game(p_game uuid, p_user uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_game public.team_session_games;
  v_group uuid;
  v_puuids text[];
  v_linked boolean;
begin
  if p_user is null then
    return false;
  end if;
  select * into v_game from public.team_session_games where id = p_game;
  if v_game.id is null or jsonb_typeof(v_game.match_json -> 'info' -> 'participants') is distinct from 'array' then
    return false;
  end if;
  v_group := private.team_session_group(v_game.session_id);
  -- A member of the game's group (trial players are members too).
  if not exists (select 1 from public.group_members m where m.user_id = p_user and m.group_id = v_group) then
    return false;
  end if;
  select coalesce(array_agg(p ->> 'puuid'), '{}') into v_puuids
  from jsonb_array_elements(v_game.match_json -> 'info' -> 'participants') p
  where jsonb_typeof(p) = 'object' and (p ->> 'puuid') is not null;
  if exists (
    select 1 from public.group_members m
    where m.user_id = p_user and m.group_id = v_group and m.puuid_status = 'verified' and m.puuid = any (v_puuids)
  ) then
    return true;
  end if;
  -- Linked accounts (20261202160000), when that table exists.
  if to_regclass('public.member_riot_accounts') is not null then
    execute 'select exists (select 1 from public.member_riot_accounts a where a.user_id = $1 and a.puuid_status = ''verified'' and a.puuid = any ($2))'
      into v_linked using p_user, v_puuids;
    return coalesce(v_linked, false);
  end if;
  return false;
end;
$$;
-- Only the definer RPC below calls it (Cyber hygiene).
revoke all on function private.played_team_game(uuid, uuid) from public, anon, authenticated;

-- The two-argument function is replaced by the three-argument one (p_force defaults to false: the apps' calls keep
-- working unchanged).
drop function if exists public.set_team_game_timeline_summary(uuid, jsonb);

create or replace function public.set_team_game_timeline_summary(p_game uuid, p_summary jsonb, p_force boolean default false)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_game public.team_session_games;
  v_group uuid;
  v_staff boolean;
  v_new_pos text;
  v_old_pos text;
  v_new_raw text;
  v_old_raw text;
  v_new_v int;
  v_old_v int;
begin
  if v_uid is null or p_summary is null or jsonb_typeof(p_summary) is distinct from 'object' then
    return false;
  end if;
  if pg_column_size(p_summary) > 256 * 1024 then
    return false;
  end if;
  select * into v_game from public.team_session_games where id = p_game;
  if v_game.id is null then
    return false;
  end if;
  -- The engine version: a whole number the server knows (never above the newest).
  v_new_raw := p_summary -> 'players' -> 'objectiveRules' ->> 'v';
  if v_new_raw is not null then
    if v_new_raw !~ '^\d{1,4}$' then
      return false;
    end if;
    v_new_v := v_new_raw::int;
    if v_new_v < 1 or v_new_v > private.max_objective_rules_version() then
      return false;
    end if;
  end if;
  v_new_pos := p_summary -> 'players' ->> 'positions';
  v_old_pos := v_game.timeline_summary -> 'players' ->> 'positions';
  v_old_raw := v_game.timeline_summary -> 'players' -> 'objectiveRules' ->> 'v';
  v_old_v := case when v_old_raw ~ '^\d{1,4}$' then v_old_raw::int end;
  v_group := private.team_session_group(v_game.session_id);
  v_staff := v_game.reported_by = v_uid or private.is_group_staff(v_group, v_uid) or private.can_manage_session(v_group, v_uid);

  if v_staff then
    -- Never back from a minimap reading to a timeline one without p_force, unless the new summary comes from a newer engine.
    if not p_force and v_old_pos = 'minimap' and v_new_pos is distinct from 'minimap'
       and (v_new_v is null or v_old_v is null or v_new_v <= v_old_v) then
      return false;
    end if;
  else
    -- A player of the game, with a reading of its minimap, over an empty, a timeline or their own summary only.
    if v_new_pos is distinct from 'minimap' or v_new_v is null or not private.played_team_game(p_game, v_uid) then
      return false;
    end if;
    if v_game.timeline_summary is not null and v_old_pos = 'minimap' and v_game.timeline_summary_by is distinct from v_uid then
      return false;
    end if;
  end if;
  update public.team_session_games set timeline_summary = p_summary, timeline_summary_by = v_uid where id = p_game;
  return true;
end;
$$;
revoke all on function public.set_team_game_timeline_summary(uuid, jsonb, boolean) from public, anon;
grant execute on function public.set_team_game_timeline_summary(uuid, jsonb, boolean) to authenticated;
