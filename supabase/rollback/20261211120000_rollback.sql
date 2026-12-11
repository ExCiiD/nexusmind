-- Rollback of 20261211120000_team_lab_peer_detection.sql (Team Lab: the whole roster). Re-runnable.
-- Deletes every teammate detection (lines with submitted_by), the verdicts and the refusals, drops what the migration
-- added, and restores team_lab_roster and submit_team_lab_game as 20261205230000_team_mistake_lab.sql wrote them.

drop trigger if exists team_lab_peer_member_left on public.group_members;
drop function if exists private.team_lab_forget_peer_on_leave();
drop function if exists public.set_team_lab_peer_detection(boolean);
drop function if exists public.review_team_lab_detection(uuid, text, text, integer, text, text);
drop function if exists public.submit_team_lab_peer_game(uuid, uuid, jsonb, jsonb);

do $$
begin
  if to_regclass('public.team_lab_games') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'team_lab_games' and column_name = 'submitted_by') then
    delete from public.team_lab_games where submitted_by is not null;
  end if;
end $$;

-- The original functions (20261205230000), before the helper they no longer call is dropped.
create or replace function public.team_lab_roster(p_group uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'min', private.team_lab_min_players(),
    'me', (select p.player_key from private.team_lab_players(p_group) p where p.user_id = v_uid limit 1),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('key', x.player_key, 'userId', x.user_id, 'name', x.name, 'puuids', x.puuids) order by x.name, x.player_key)
      from (
        select p.player_key, p.user_id,
               coalesce(
                 (select coalesce(nullif(btrim(m.display_name), ''), m.riot_id) from public.group_members m where m.group_id = p_group and m.user_id = p.user_id),
                 (select coalesce(nullif(btrim(g.display_name), ''), g.game_name) from public.group_guest_players g where 'guest:' || g.id::text = p.player_key),
                 '?'
               ) as name,
               array_agg(distinct p.puuid order by p.puuid) as puuids
        from private.team_lab_players(p_group) p
        group by p.player_key, p.user_id
      ) x
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.team_lab_roster(uuid) from public, anon;
grant execute on function public.team_lab_roster(uuid) to authenticated;

create or replace function public.submit_team_lab_game(p_group uuid, p_game jsonb, p_mistakes jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_match   text;
  v_puuid   text;
  v_allies  text[];
  v_keys    text[];
  v_played  timestamptz;
  v_win     boolean;
  v_count   integer;
begin
  if v_uid is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  if not exists (select 1 from private.team_lab_players(p_group) p where p.user_id = v_uid) then
    raise exception 'NOT_A_ROSTER_PLAYER' using errcode = '42501';
  end if;
  if not private.team_lab_author_shares(p_group, v_uid) then
    raise exception 'NO_CONSENT' using errcode = '42501';
  end if;

  -- The game.
  if p_game is null or jsonb_typeof(p_game) <> 'object'
     or jsonb_typeof(p_game->'matchId') is distinct from 'string'
     or jsonb_typeof(p_game->'puuid') is distinct from 'string'
     or jsonb_typeof(p_game->'champion') is distinct from 'string'
     or jsonb_typeof(p_game->'win') is distinct from 'boolean'
     or jsonb_typeof(p_game->'playedAt') is distinct from 'string'
     or jsonb_typeof(p_game->'durationSec') is distinct from 'number'
     or jsonb_typeof(p_game->'allies') is distinct from 'array'
     or jsonb_array_length(p_game->'allies') <> 5
     or exists (select 1 from jsonb_array_elements(p_game->'allies') a where jsonb_typeof(a) <> 'string' or (a #>> '{}') !~ '^[A-Za-z0-9_-]{20,100}$')
     or (p_game ? 'role' and jsonb_typeof(p_game->'role') not in ('string', 'null'))
     or (p_game ? 'hasVideo' and jsonb_typeof(p_game->'hasVideo') <> 'boolean') then
    raise exception 'BAD_GAME' using errcode = '22023';
  end if;
  v_match := p_game->>'matchId';
  v_puuid := p_game->>'puuid';
  v_win := (p_game->>'win')::boolean;
  select array_agg(distinct a #>> '{}' order by a #>> '{}') into v_allies from jsonb_array_elements(p_game->'allies') a;
  if cardinality(v_allies) <> 5 then
    raise exception 'BAD_GAME' using errcode = '22023';
  end if;
  begin
    v_played := (p_game->>'playedAt')::timestamptz;
  exception when others then
    raise exception 'BAD_GAME' using errcode = '22023';
  end;
  if v_played < now() - interval '120 days' or v_played > now() + interval '5 minutes' then
    raise exception 'BAD_GAME' using errcode = '22023';
  end if;

  -- The author played it, under one of their own verified puuids, on that side.
  if not (v_puuid = any (v_allies))
     or not exists (select 1 from private.team_lab_players(p_group) p where p.user_id = v_uid and p.puuid = v_puuid) then
    raise exception 'NOT_MY_GAME' using errcode = '42501';
  end if;

  -- The rule: at least 5 roster players (starters and subs) on the author's side.
  select coalesce(array_agg(distinct p.player_key order by p.player_key), '{}') into v_keys
  from private.team_lab_players(p_group) p where p.puuid = any (v_allies);
  if cardinality(v_keys) < private.team_lab_min_players() then
    raise exception 'NOT_A_TEAM_GAME' using errcode = '22023';
  end if;

  -- Cyber LB2: no comparison with the other copies of the match (the first sender would win, and a false copy could
  -- block the honest ones). Each author owns their line; the Lab keeps the majority's result when copies disagree.

  -- The mistakes.
  if p_mistakes is null or jsonb_typeof(p_mistakes) <> 'array' or jsonb_array_length(p_mistakes) > 200
     or exists (
       select 1 from jsonb_array_elements(p_mistakes) r
       where jsonb_typeof(r) <> 'object'
          or jsonb_typeof(r->'slug') is distinct from 'string'
          or jsonb_typeof(r->'label') is distinct from 'string'
          or jsonb_typeof(r->'category') is distinct from 'string'
          or jsonb_typeof(r->'gameTimeSec') is distinct from 'number'
          or jsonb_typeof(r->'severity') is distinct from 'number'
          or (r ? 'tier' and jsonb_typeof(r->'tier') not in ('string', 'null'))
          or (r ? 'gold' and jsonb_typeof(r->'gold') not in ('number', 'null'))
          or (r ? 'garbageTime' and jsonb_typeof(r->'garbageTime') <> 'boolean')
          or (r ? 'autoDetected' and jsonb_typeof(r->'autoDetected') <> 'boolean')
          or (r ? 'hasVideo' and jsonb_typeof(r->'hasVideo') <> 'boolean')
     ) then
    raise exception 'BAD_MISTAKES' using errcode = '22023';
  end if;

  -- Kept 120 days; at most 50,000 mistakes per group and 15,000 per player (Cyber LB5: one player cannot fill the group).
  delete from public.team_lab_games g where g.group_id = p_group and g.played_at < now() - interval '120 days';
  select count(*) into v_count from public.team_lab_mistakes m
  where m.group_id = p_group and not (m.match_id = v_match and m.user_id = v_uid);
  if v_count + jsonb_array_length(p_mistakes) > 50000 then
    raise exception 'GROUP_FULL' using errcode = '54000';
  end if;
  select count(*) into v_count from public.team_lab_mistakes m
  where m.group_id = p_group and m.user_id = v_uid and m.match_id <> v_match;
  if v_count + jsonb_array_length(p_mistakes) > 15000 then
    raise exception 'PLAYER_FULL' using errcode = '54000';
  end if;

  insert into public.team_lab_games as g (group_id, match_id, user_id, puuid, champion, role, win, played_at, duration_sec, allies, roster_keys, has_video, submitted_at)
  values (p_group, v_match, v_uid, v_puuid, p_game->>'champion', nullif(p_game->>'role', ''), v_win, v_played,
          round((p_game->>'durationSec')::numeric)::integer, v_allies, v_keys, coalesce((p_game->>'hasVideo')::boolean, false), now())
  on conflict (group_id, match_id, user_id) do update
    set puuid = excluded.puuid, champion = excluded.champion, role = excluded.role, win = excluded.win,
        played_at = excluded.played_at, duration_sec = excluded.duration_sec, allies = excluded.allies,
        roster_keys = excluded.roster_keys, has_video = excluded.has_video, submitted_at = excluded.submitted_at;

  delete from public.team_lab_mistakes m where m.group_id = p_group and m.match_id = v_match and m.user_id = v_uid;
  insert into public.team_lab_mistakes (group_id, match_id, user_id, ord, tag_slug, tag_label, tag_category, game_time_sec,
                                        severity, tier, gold, garbage_time, auto_detected, has_video)
  select p_group, v_match, v_uid, (r.n - 1)::smallint, r.v->>'slug', btrim(r.v->>'label'), r.v->>'category',
         round((r.v->>'gameTimeSec')::numeric)::integer, round((r.v->>'severity')::numeric)::smallint,
         nullif(r.v->>'tier', ''), case when jsonb_typeof(r.v->'gold') = 'number' then round((r.v->>'gold')::numeric)::integer end,
         coalesce((r.v->>'garbageTime')::boolean, false), coalesce((r.v->>'autoDetected')::boolean, false),
         coalesce((r.v->>'hasVideo')::boolean, false)
  from jsonb_array_elements(p_mistakes) with ordinality as r(v, n);

  return jsonb_build_object('stored', true, 'rosterKeys', to_jsonb(v_keys));
end;
$$;
revoke all on function public.submit_team_lab_game(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.submit_team_lab_game(uuid, jsonb, jsonb) to authenticated;

drop function if exists private.team_lab_peer_target_ok(uuid, uuid);
drop function if exists private.team_lab_peer_lock(uuid);
drop table if exists private.team_lab_peer_rate;
drop table if exists private.team_lab_detector_tags;
drop table if exists public.team_lab_peer_verdicts;
drop table if exists public.team_lab_peer_optout;
drop index if exists public.team_lab_games_submitted_by_idx;
alter table if exists public.team_lab_games drop column if exists submitted_by;
