-- A player's profile: their stats over every tournament and every scrim they played, all teams together (07/12/2026,
-- DECISIONS 07/12 « Profil joueur »). WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261207190000_rollback.sql. Test: scripts/test-player-competitive-profile.mjs (PGlite).
--
-- 1. public.player_competitive_games: ONE row per player and team game they played for one of their groups (custom
--    games, queueId 0: scrims and tournament games), with THEIR figures only: champion, role, result, K/D/A, CS, gold,
--    damage, vision, wards, their team's kills and damage (for KP and damage share), the champion facing them in their
--    role, and their lobby percentiles on the six MVP stats (the app turns them into the MVP score with its own weights,
--    weeklyAwardsCore). No other player's name, puuid or line is kept. A snapshot, like tournament_player_records: it
--    stays the player's when they leave the group or the group is deleted (« toutes teams confondues », « depuis qu'il
--    est inscrit »), and goes with their account. A game deleted from its session (the group still there) is removed.
--    No client reads or writes it: RLS on, no policy, no grant; only the functions below.
-- 2. private.capture_competitive_game(game): (re)writes a game's rows, from team_session_games.match_json. Called by
--    triggers: a game fetched or changed; a member joining or getting a verified puuid (their group's past games); a
--    linked account verified (member_riot_accounts); a tournament match linked to its slot (kind scrim → tournament).
--    A player is one of the GROUP's members (any role) whose verified account (main or linked) is on the team's side:
--    our_team_id when stored, else the side holding the most of the group's verified accounts. Remakes (< 300 s, early
--    surrender) are left out, like the MVP score.
-- 3. private.can_view_player_profile(user): the player; a member (player or staff) of a group the player is in now;
--    any signed-in user when the player turned « Profil public » on. That switch is user_trophy_settings.trophies_public
--    (set_my_trophies_public), widened from the trophy room to the whole profile: one switch, off by default.
-- 4. public.get_player_competitive_profile(user): FORBIDDEN unless (3). Returns { player, games, tournaments }:
--    the player's own rows of (1) (5,000 most recent), and their tournaments (tournament_player_records: every
--    tournament they played, live or finished, whatever the group) with the team's matches ALREADY PLAYED (opponent,
--    score, result; never an upcoming match nor a slot's start: Cyber PJ1).
--    Never a match body, never another player's figures.
--
-- Security notes for Cyber: the lobby percentiles are derived from the other nine players' stats (each one a share of
-- the lobby below the player); a percentile cannot be turned back into another player's numbers. The role norms below
-- copy weeklyAwardsCore.ROLE_NORMS (same values, MVP score v2): change both together.
-- Cost: one row (~300 bytes) per player and game; the triggers read one match body each.

-- ── 1. The snapshot ──────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.player_competitive_games (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id) on delete cascade,
  -- team_session_games.id; no foreign key: the row outlives the group (and so the game) when the group is deleted.
  game_id             uuid not null,
  group_id            uuid references public.groups (id) on delete set null,
  group_name          text check (group_name is null or char_length(group_name) <= 120),
  kind                text not null check (kind in ('scrim', 'tournament')),
  tournament_id       uuid references public.tournaments (id) on delete set null,
  tournament_match_id uuid references public.tournament_matches (id) on delete set null,
  played_at           timestamptz not null,
  duration_sec        integer not null check (duration_sec between 0 and 20000),
  champion            text check (champion is null or champion ~ '^[A-Za-z0-9 .''&-]{1,40}$'),
  role                text check (role is null or role in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT')),
  win                 boolean not null,
  kills               integer not null check (kills >= 0),
  deaths              integer not null check (deaths >= 0),
  assists             integer not null check (assists >= 0),
  cs                  integer not null check (cs >= 0),
  gold                integer not null check (gold >= 0),
  damage              integer not null check (damage >= 0),
  vision              integer not null check (vision >= 0),
  wards_placed        integer not null default 0 check (wards_placed >= 0),
  control_wards       integer not null default 0 check (control_wards >= 0),
  team_kills          integer not null check (team_kills >= 0),
  team_damage         integer not null check (team_damage >= 0),
  opponent_champion   text check (opponent_champion is null or opponent_champion ~ '^[A-Za-z0-9 .''&-]{1,40}$'),
  -- { kda, kp, damage, gold, cs, vision }: share of the lobby below the player (0–1, ties half), null with < 2 players.
  lobby_pct           jsonb check (lobby_pct is null or jsonb_typeof(lobby_pct) = 'object'),
  updated_at          timestamptz not null default now(),
  unique (user_id, game_id)
);
create index if not exists player_competitive_games_user_idx on public.player_competitive_games (user_id, played_at desc);
create index if not exists player_competitive_games_game_idx on public.player_competitive_games (game_id);
create index if not exists player_competitive_games_group_idx on public.player_competitive_games (group_id);
create index if not exists player_competitive_games_tournament_idx on public.player_competitive_games (tournament_id);
create index if not exists player_competitive_games_match_idx on public.player_competitive_games (tournament_match_id);

alter table public.player_competitive_games enable row level security;
revoke all on table public.player_competitive_games from public, anon, authenticated;

-- ── 2. Capture ───────────────────────────────────────────────────────────────────────────────────────────────────

-- TOP / JUNGLE / MID / ADC / SUPPORT from a Riot position (weeklyAwardsCore.toScoreRole); null otherwise.
create or replace function private.competitive_role(p_position text)
returns text language sql immutable set search_path = ''
as $$
  select case upper(btrim(coalesce(p_position, '')))
    when 'TOP' then 'TOP' when 'JUNGLE' then 'JUNGLE' when 'JUNGLER' then 'JUNGLE'
    when 'MIDDLE' then 'MID' when 'MID' then 'MID'
    when 'BOTTOM' then 'ADC' when 'ADC' then 'ADC' when 'BOT' then 'ADC'
    when 'UTILITY' then 'SUPPORT' when 'SUPPORT' then 'SUPPORT' when 'SUP' then 'SUPPORT'
    else null end
$$;
revoke all on function private.competitive_role(text) from public, anon, authenticated;

-- weeklyAwardsCore.lobbyPercentile: share of `p_others` below `p_value`, ties (within a billionth) counting half.
create or replace function private.lobby_percentile(p_value double precision, p_others double precision[])
returns double precision language plpgsql immutable set search_path = ''
as $$
declare
  v_tol double precision := 1e-9 * greatest(1, abs(p_value));
  v_below double precision := 0;
  v_o double precision;
begin
  if p_others is null or cardinality(p_others) = 0 then return 0.5; end if;
  foreach v_o in array p_others loop
    if abs(v_o - p_value) <= v_tol then v_below := v_below + 0.5;
    elsif v_o < p_value then v_below := v_below + 1;
    end if;
  end loop;
  return v_below / cardinality(p_others);
end;
$$;
revoke all on function private.lobby_percentile(double precision, double precision[]) from public, anon, authenticated;

-- A safe integer from a match field (missing, null, text or negative reads 0).
create or replace function private.competitive_int(p jsonb, p_key text)
returns integer language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(p -> p_key) = 'number' then greatest(0, least(2000000000, floor((p ->> p_key)::numeric)))::integer else 0 end
$$;
revoke all on function private.competitive_int(jsonb, text) from public, anon, authenticated;

-- A champion name kept only when it looks like one.
create or replace function private.competitive_champion(p jsonb)
returns text language sql immutable set search_path = ''
as $$
  select case when coalesce(p ->> 'championName', '') ~ '^[A-Za-z0-9 .''&-]{1,40}$' then p ->> 'championName'
              when coalesce(p ->> 'championId', '') ~ '^[0-9]{1,6}$' then p ->> 'championId'
              else null end
$$;
revoke all on function private.competitive_champion(jsonb) from public, anon, authenticated;

-- (Re)writes one game's rows. Anything that is not a fetched custom game of a team session leaves no row.
create or replace function private.capture_competitive_game(p_game uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_match jsonb;
  v_status text;
  v_our integer;
  v_group uuid;
  v_group_name text;
  v_event uuid;
  v_created timestamptz;
  v_tmatch uuid;
  v_tournament uuid;
  v_duration double precision;
  v_played timestamptz;
  v_side integer;
  v_users uuid[];
  v_kind text;
  v_acc_users uuid[];
  v_acc_puuids text[];
begin
  select g.match_json, g.status, g.our_team_id, s.group_id, s.calendar_event_id, g.created_at, gr.name, s.event_kind
    into v_match, v_status, v_our, v_group, v_event, v_created, v_group_name, v_kind
  from public.team_session_games g
  join public.team_sessions s on s.id = g.session_id
  left join public.groups gr on gr.id = s.group_id
  where g.id = p_game;

  if v_group is null or v_status is distinct from 'fetched' or v_match is null
     or coalesce(v_match -> 'info' ->> 'queueId', '') <> '0'
     or jsonb_typeof(v_match -> 'info' -> 'participants') is distinct from 'array' then
    delete from public.player_competitive_games where game_id = p_game;
    return;
  end if;

  -- Riot gave milliseconds before patch 11.20; no game lasts 20,000 seconds (weeklyAwardsCore.scoreGame).
  v_duration := case when jsonb_typeof(v_match -> 'info' -> 'gameDuration') = 'number' then (v_match -> 'info' ->> 'gameDuration')::double precision else 0 end;
  if v_duration > 20000 then v_duration := v_duration / 1000; end if;
  if v_duration < 300 or exists (
    select 1 from jsonb_array_elements(v_match -> 'info' -> 'participants') p(value)
    where (p.value ->> 'gameEndedInEarlySurrender') = 'true'
  ) then
    delete from public.player_competitive_games where game_id = p_game;
    return;
  end if;

  v_played := coalesce(
    case when coalesce(v_match -> 'info' ->> 'gameStartTimestamp', '') ~ '^[0-9]{10,14}$' and (v_match -> 'info' ->> 'gameStartTimestamp')::bigint > 0
         then to_timestamp((v_match -> 'info' ->> 'gameStartTimestamp')::bigint / 1000.0) end,
    case when coalesce(v_match -> 'info' ->> 'gameCreation', '') ~ '^[0-9]{10,14}$' and (v_match -> 'info' ->> 'gameCreation')::bigint > 0
         then to_timestamp((v_match -> 'info' ->> 'gameCreation')::bigint / 1000.0) end,
    v_created);

  -- A tournament game: its session's slot is a tournament match's.
  if v_event is not null then
    select m.id, m.tournament_id into v_tmatch, v_tournament
    from public.tournament_matches m where m.calendar_event_id = v_event and m.group_id = v_group limit 1;
  end if;

  -- The group's verified accounts (main and linked) of its members, then the team's side.
  -- A puuid two members claim matches nobody (memberMatch.ts, Cyber D2).
  with acc as (
    select m.user_id, m.puuid from public.group_members m
    where m.group_id = v_group and m.puuid_status = 'verified' and m.puuid is not null
    union
    select a.user_id, a.puuid from public.member_riot_accounts a
    join public.group_members m on m.user_id = a.user_id and m.group_id = v_group
    where a.puuid_status = 'verified' and a.puuid is not null
  ), single as (select puuid from acc group by puuid having count(distinct user_id) = 1)
  select coalesce(array_agg(acc.user_id order by acc.puuid), '{}'), coalesce(array_agg(acc.puuid order by acc.puuid), '{}')
    into v_acc_users, v_acc_puuids
  from acc join single using (puuid);

  v_side := case when v_our in (100, 200) then v_our end;
  if v_side is null then
    select (p.value ->> 'teamId')::int into v_side
    from jsonb_array_elements(v_match -> 'info' -> 'participants') p(value)
    join unnest(v_acc_users, v_acc_puuids) a(user_id, puuid) on a.puuid = p.value ->> 'puuid'
    where p.value ->> 'teamId' in ('100', '200')
    group by 1 order by count(*) desc, 1 limit 1;
  end if;

  with parts as (
    select p.ord, p.value as v,
           case when p.value ->> 'teamId' ~ '^[0-9]{1,4}$' then (p.value ->> 'teamId')::int else 0 end as team,
           p.value ->> 'puuid' as puuid,
           coalesce(private.competitive_role(p.value ->> 'teamPosition'), private.competitive_role(p.value ->> 'individualPosition')) as role,
           private.competitive_int(p.value, 'kills') as k, private.competitive_int(p.value, 'deaths') as d,
           private.competitive_int(p.value, 'assists') as a,
           private.competitive_int(p.value, 'totalDamageDealtToChampions') as dmg,
           private.competitive_int(p.value, 'goldEarned') as gold,
           private.competitive_int(p.value, 'totalMinionsKilled') + private.competitive_int(p.value, 'neutralMinionsKilled') as cs,
           private.competitive_int(p.value, 'visionScore') as vision
    from jsonb_array_elements(v_match -> 'info' -> 'participants') with ordinality p(value, ord)
    where jsonb_typeof(p.value) = 'object' and coalesce(p.value ->> 'puuid', '') <> ''
  ),
  teams as (select team, sum(k)::int as kills, sum(dmg)::bigint as dmg from parts group by team),
  -- weeklyAwardsCore.ROLE_NORMS (MVP score v2): ANY for a player without a position.
  norms(role, kda, kp, damage, gold, cs, vision) as (values
    ('TOP', 1.83, 0.355, 0.216, 411.0, 7.16, 0.82), ('JUNGLE', 2.67, 0.514, 0.189, 446.0, 6.73, 0.88),
    ('MID', 2.22, 0.436, 0.226, 418.0, 7.19, 0.71), ('ADC', 2.24, 0.478, 0.233, 479.0, 7.58, 0.62),
    ('SUPPORT', 2.71, 0.553, 0.102, 309.0, 1.05, 2.54), ('ANY', 2.33, 0.469, 0.198, 413.0, 6.77, 0.84)
  ),
  normed as (
    select pa.*, t.kills as team_kills, t.dmg as team_dmg,
      ((pa.k + pa.a)::double precision / greatest(1, pa.d)) / n.kda as m_kda,
      (case when t.kills > 0 then (pa.k + pa.a)::double precision / t.kills else 0 end) / n.kp as m_kp,
      (case when t.dmg > 0 then pa.dmg::double precision / t.dmg else 0 end) / n.damage as m_damage,
      (pa.gold / (v_duration / 60)) / n.gold as m_gold,
      (pa.cs / (v_duration / 60)) / n.cs as m_cs,
      (pa.vision / (v_duration / 60)) / n.vision as m_vision
    from parts pa join teams t on t.team = pa.team join norms n on n.role = coalesce(pa.role, 'ANY')
  ),
  mine as (
    select distinct on (a.user_id) a.user_id, me.*
    from normed me join unnest(v_acc_users, v_acc_puuids) a(user_id, puuid) on a.puuid = me.puuid
    where me.team = v_side
    order by a.user_id, me.ord
  ),
  picked as (
    select me.user_id, me.v, me.role, me.k, me.d, me.a, me.cs, me.gold, me.dmg, me.vision, me.team_kills, me.team_dmg,
      (select private.competitive_champion(o.v) from parts o
        where o.team <> me.team and me.role is not null and o.role = me.role order by o.ord limit 1) as opp,
      case when (select count(*) from normed o where o.ord <> me.ord) = 0 then null else jsonb_build_object(
        'kda', round(private.lobby_percentile(me.m_kda, array(select o.m_kda from normed o where o.ord <> me.ord))::numeric, 4),
        'kp', round(private.lobby_percentile(me.m_kp, array(select o.m_kp from normed o where o.ord <> me.ord))::numeric, 4),
        'damage', round(private.lobby_percentile(me.m_damage, array(select o.m_damage from normed o where o.ord <> me.ord))::numeric, 4),
        'gold', round(private.lobby_percentile(me.m_gold, array(select o.m_gold from normed o where o.ord <> me.ord))::numeric, 4),
        'cs', round(private.lobby_percentile(me.m_cs, array(select o.m_cs from normed o where o.ord <> me.ord))::numeric, 4),
        'vision', round(private.lobby_percentile(me.m_vision, array(select o.m_vision from normed o where o.ord <> me.ord))::numeric, 4)
      ) end as pct
    from mine me
  ),
  written as (
    insert into public.player_competitive_games as r (
      user_id, game_id, group_id, group_name, kind, tournament_id, tournament_match_id, played_at, duration_sec,
      champion, role, win, kills, deaths, assists, cs, gold, damage, vision, wards_placed, control_wards,
      team_kills, team_damage, opponent_champion, lobby_pct, updated_at)
    select x.user_id, p_game, v_group, left(v_group_name, 120),
           case when v_tmatch is not null or v_kind = 'tournament' then 'tournament' else 'scrim' end, v_tournament, v_tmatch, v_played,
           round(v_duration)::int, private.competitive_champion(x.v), x.role, (x.v ->> 'win') = 'true',
           x.k, x.d, x.a, x.cs, x.gold, x.dmg, x.vision,
           private.competitive_int(x.v, 'wardsPlaced'), private.competitive_int(x.v, 'visionWardsBoughtInGame'),
           x.team_kills, least(x.team_dmg, 2000000000)::int, x.opp, x.pct, now()
    from picked x
    on conflict (user_id, game_id) do update set
      group_id = excluded.group_id, group_name = excluded.group_name, kind = excluded.kind,
      tournament_id = excluded.tournament_id, tournament_match_id = excluded.tournament_match_id,
      played_at = excluded.played_at, duration_sec = excluded.duration_sec, champion = excluded.champion,
      role = excluded.role, win = excluded.win, kills = excluded.kills, deaths = excluded.deaths,
      assists = excluded.assists, cs = excluded.cs, gold = excluded.gold, damage = excluded.damage,
      vision = excluded.vision, wards_placed = excluded.wards_placed, control_wards = excluded.control_wards,
      team_kills = excluded.team_kills, team_damage = excluded.team_damage,
      opponent_champion = excluded.opponent_champion, lobby_pct = excluded.lobby_pct, updated_at = now()
    returning r.user_id
  )
  select coalesce(array_agg(user_id), '{}') into v_users from written;

  -- A player no longer on the team's side of this game (side corrected, account unlinked while still a member).
  delete from public.player_competitive_games r
  where r.game_id = p_game and not (r.user_id = any (v_users))
    and exists (select 1 from public.group_members m where m.group_id = v_group and m.user_id = r.user_id);
end;
$$;
revoke all on function private.capture_competitive_game(uuid) from public, anon, authenticated;

-- Every game of a group (a member joined or got verified). Bounded by the group's custom games.
create or replace function private.capture_competitive_group(p_group uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  for v_id in
    select g.id from public.team_session_games g join public.team_sessions s on s.id = g.session_id
    where s.group_id = p_group and g.status = 'fetched' and g.match_json is not null
      and coalesce(g.match_json -> 'info' ->> 'queueId', '') = '0'
  loop
    perform private.capture_competitive_game(v_id);
  end loop;
end;
$$;
revoke all on function private.capture_competitive_group(uuid) from public, anon, authenticated;

create or replace function private.player_competitive_games_on_game()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- The group still there: the game was removed from its session; gone with the group: the player keeps it.
    delete from public.player_competitive_games r
    where r.game_id = old.id and r.group_id is not null and exists (select 1 from public.groups g where g.id = r.group_id);
    return old;
  end if;
  perform private.capture_competitive_game(new.id);
  return new;
end;
$$;
revoke all on function private.player_competitive_games_on_game() from public, anon, authenticated;
drop trigger if exists player_competitive_games_on_game on public.team_session_games;
create trigger player_competitive_games_on_game
  after insert or update of status, match_json, our_team_id or delete on public.team_session_games
  for each row execute function private.player_competitive_games_on_game();

create or replace function private.player_competitive_games_on_member()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.puuid_status = 'verified' and new.puuid is not null
     and (tg_op = 'INSERT' or old.puuid is distinct from new.puuid or old.puuid_status is distinct from new.puuid_status) then
    perform private.capture_competitive_group(new.group_id);
  end if;
  return new;
end;
$$;
revoke all on function private.player_competitive_games_on_member() from public, anon, authenticated;
drop trigger if exists player_competitive_games_on_member on public.group_members;
create trigger player_competitive_games_on_member
  after insert or update of puuid, puuid_status on public.group_members
  for each row execute function private.player_competitive_games_on_member();

create or replace function private.player_competitive_games_on_linked()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_group uuid;
begin
  if new.puuid_status = 'verified' and new.puuid is not null
     and (old.puuid is distinct from new.puuid or old.puuid_status is distinct from new.puuid_status) then
    for v_group in select m.group_id from public.group_members m where m.user_id = new.user_id loop
      perform private.capture_competitive_group(v_group);
    end loop;
  end if;
  return new;
end;
$$;
revoke all on function private.player_competitive_games_on_linked() from public, anon, authenticated;
drop trigger if exists player_competitive_games_on_linked on public.member_riot_accounts;
create trigger player_competitive_games_on_linked
  after update of puuid, puuid_status on public.member_riot_accounts
  for each row execute function private.player_competitive_games_on_linked();

-- A tournament match linked to (or moved off) a slot: its session's games change kind.
create or replace function private.player_competitive_games_on_tmatch()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  for v_id in
    select g.id from public.team_session_games g join public.team_sessions s on s.id = g.session_id
    where s.calendar_event_id = new.calendar_event_id
       or (tg_op = 'UPDATE' and s.calendar_event_id = old.calendar_event_id)
  loop
    perform private.capture_competitive_game(v_id);
  end loop;
  return new;
end;
$$;
revoke all on function private.player_competitive_games_on_tmatch() from public, anon, authenticated;
drop trigger if exists player_competitive_games_on_tmatch on public.tournament_matches;
create trigger player_competitive_games_on_tmatch
  after insert or update of calendar_event_id on public.tournament_matches
  for each row execute function private.player_competitive_games_on_tmatch();

-- ── 3. Who sees a profile ────────────────────────────────────────────────────────────────────────────────────────

create or replace function private.can_view_player_profile(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and p_user is not null and (
    p_user = (select auth.uid())
    or exists (
      select 1 from public.group_members a join public.group_members b on b.group_id = a.group_id
      where a.user_id = (select auth.uid()) and b.user_id = p_user
    )
    or exists (select 1 from public.user_trophy_settings s where s.user_id = p_user and s.trophies_public)
  )
$$;
revoke all on function private.can_view_player_profile(uuid) from public, anon, authenticated;

-- ── 4. The profile's stats ───────────────────────────────────────────────────────────────────────────────────────

create or replace function public.get_player_competitive_profile(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not private.can_view_player_profile(p_user) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'player', (
      select jsonb_build_object('displayName', m.display_name, 'riotId', m.riot_id)
      from public.group_members m
      where m.user_id = p_user
      order by exists (select 1 from public.group_members v where v.group_id = m.group_id and v.user_id = v_uid) desc,
               m.joined_at desc
      limit 1
    ),
    'games', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'groupId', r.group_id, 'groupName', r.group_name,
        'tournamentId', r.tournament_id, 'tournamentMatchId', r.tournament_match_id,
        'playedAt', r.played_at, 'durationSec', r.duration_sec, 'champion', r.champion, 'role', r.role, 'win', r.win,
        'kills', r.kills, 'deaths', r.deaths, 'assists', r.assists, 'cs', r.cs, 'gold', r.gold, 'damage', r.damage,
        'vision', r.vision, 'wardsPlaced', r.wards_placed, 'controlWards', r.control_wards,
        'teamKills', r.team_kills, 'teamDamage', r.team_damage, 'opponentChampion', r.opponent_champion, 'pct', r.lobby_pct
      ) order by r.played_at desc)
      from (select * from public.player_competitive_games where user_id = p_user order by played_at desc limit 5000) r
    ), '[]'::jsonb),
    'tournaments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tournamentId', r.tournament_id, 'groupId', r.group_id,
        'name', coalesce(t.name, r.tournament_name), 'color', coalesce(t.color, r.color),
        'groupName', coalesce(r.group_name, g.name), 'kind', coalesce(t.kind, r.tournament_kind),
        'status', case when r.finished_on is not null then 'finished' else t.status end,
        'startsOn', t.starts_on, 'endsOn', t.ends_on, 'finishedOn', r.finished_on,
        'placeFrom', coalesce(r.place_from, t.final_place_from), 'placeTo', coalesce(r.place_to, t.final_place_to),
        'gamesPlayed', r.games_played, 'gamesTotal', r.games_total,
        'matches', coalesce((
          -- Cyber PJ1: only matches already played (a result, or a typed date in the past), never the slot's start:
          -- a profile must not show a team's upcoming schedule. Date: the typed one, else the first game captured, else
          -- when the result was set.
          select jsonb_agg(jsonb_build_object(
            'id', pm.id, 'playedAt', pm.at, 'opponent', pm.opponent, 'phase', pm.phase,
            'bo', pm.bo, 'result', pm.result, 'ourScore', pm.our_score, 'theirScore', pm.their_score
          ) order by pm.at nulls last, pm.created_at)
          from (
            select m.id, m.phase, m.bo, m.result, m.our_score, m.their_score, m.created_at, tt.name as opponent,
                   coalesce(m.played_at,
                            (select min(pg.played_at) from public.player_competitive_games pg where pg.tournament_match_id = m.id),
                            m.result_set_at) as at
            from public.tournament_matches m
            left join public.tournament_teams tt on tt.id = m.opponent_team_id
            where m.tournament_id = r.tournament_id
              and (m.result is not null or (m.played_at is not null and m.played_at <= now()))
          ) pm
        ), '[]'::jsonb)
      ) order by coalesce(r.finished_on, t.ends_on, t.starts_on) desc nulls last, coalesce(t.name, r.tournament_name))
      from public.tournament_player_records r
      left join public.tournaments t on t.id = r.tournament_id
      left join public.groups g on g.id = r.group_id
      where r.user_id = p_user and (r.finished_on is not null or t.id is not null) and t.status is distinct from 'cancelled'
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.get_player_competitive_profile(uuid) from public, anon;
grant execute on function public.get_player_competitive_profile(uuid) to authenticated;

-- ── 5. Backfill ──────────────────────────────────────────────────────────────────────────────────────────────────

select private.capture_competitive_game(g.id)
from public.team_session_games g
where g.status = 'fetched' and g.match_json is not null and coalesce(g.match_json -> 'info' ->> 'queueId', '') = '0';
