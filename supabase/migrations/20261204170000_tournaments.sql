-- Lot 26 · Tournaments and trophy room (04/12/2026, DECISIONS « Lot 26, les 12 points tranchés », report
-- docs/notes/RAPPORT_TOURNOIS_04-12.md). WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261204170000_rollback.sql.
-- ORDER: after 20261204120000_group_weekly_awards (private.weekly_awards_players) and 20261204150000_planning_staff_roles
-- (private.is_head_coach, the notification types of Lot 25).
--
-- A tournament match is an « Officiel » slot (calendar_events kind 'tournament', its scrim, its team session), linked
-- to a tournament and a stage. The bracket engine is the app's (src/lib/bracketCore.ts): the server stores what the
-- manager confirms.
--
-- 1. Tables (read by the group's members; written through the RPCs below only, no client write — Lot 25 Cyber L2):
--    tournament_series (saved names: name, color, logo), tournaments, tournament_teams (OP.GG, players and roles),
--    tournament_matches (stage, BO, result), tournament_weeks (weekly reminder: reminded / skipped / scheduled),
--    tournament_player_records (games played / games total; at the end, a snapshot that survives the group: P8),
--    user_trophy_settings (P11: a player's trophy room public to every signed-in user, off by default).
-- 2. Rights: private.can_manage_tournaments = owner, managers (the referent included), head coach (P1). The result of
--    a match is also answered by the session's responsible (or the slot's creator) while it is unknown. Reading: the
--    group's members (opponents' OP.GG included, P2); a player's trophy room: the player, the members of their groups,
--    and every signed-in user when they made it public (P11); never anon.
-- 3. The result is computed here, from the session's custom games (queueId 0) and the roster's puuids
--    (private.weekly_awards_players): one side reaches the wins of its BO → result; else the question goes to the
--    session's responsible at its end (the next day at 10:00 when it ended after 23:00, P7), then 24 h later to the
--    referent manager (else the managers, else the owner, P9).
-- 4. Two hourly pg_cron jobs (weekly reminder at the day and hour the referent manager chose, P9; result questions),
--    scheduled but OFF: private.tournament_jobs_enabled() answers false until a migration turns it on, once the
--    app that shows these notifications is out.
-- The user's precisions (DECISIONS 04/12 « Lot 26, maquette : précisions »): the full bracket is optional. The core is our
-- path (each match: stage, opponent, date — played_at when it has no slot — result, the next stage pre-filled); the
-- other teams' matches are an optional entry of the manager (tournament_other_matches), which nothing reads to
-- compute anything: the final place comes from our path, or is typed.
-- Cyber review 04/12 (docs/AUDIT_SECURITE.md): T1 a member who left mid-tournament keeps the games counted; T3 caps
-- (100 series and 300 tournaments a group, 128 teams and 128 matches a tournament: LIMIT); T4 forbid_unless volatile.
-- Identity of a tournament (P12): a name and a color (it tints the trophy); a logo only when the staff has one, in the
-- group's folder of the group-logos bucket (« <group>/tournaments/<uuid>.webp », writable by the group's management).

-- ── 1. Tables ─────────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.tournament_series (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  color      text not null default '#c8aa6e' check (color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path  text check (logo_path is null or logo_path ~ '^[0-9a-f-]{36}/tournaments/[0-9a-f-]{36}\.(webp|png|jpg)$'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists tournament_series_name_idx on public.tournament_series (group_id, lower(btrim(name)));
create index if not exists tournament_series_created_by_idx on public.tournament_series (created_by);

create table if not exists public.tournaments (
  id                uuid primary key default gen_random_uuid(),
  group_id          uuid not null references public.groups (id) on delete cascade,
  series_id         uuid references public.tournament_series (id) on delete set null,
  name              text not null check (char_length(btrim(name)) between 1 and 80),
  color             text not null default '#c8aa6e' check (color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path         text check (logo_path is null or logo_path ~ '^[0-9a-f-]{36}/tournaments/[0-9a-f-]{36}\.(webp|png|jpg)$'),
  kind              text not null check (kind in ('regular', 'oneshot')),
  format            text not null check (format in ('single_elim', 'double_elim', 'pools_single', 'pools_double', 'league')),
  bracket_size      smallint check (bracket_size is null or bracket_size in (4, 8, 16, 32, 64, 128)),
  grand_final_reset boolean not null default false,
  third_place_match boolean not null default false,
  starts_on         date not null,
  ends_on           date not null,
  games_per_week    smallint check (games_per_week is null or games_per_week between 1 and 7),
  default_bo        text not null default 'bo3' check (default_bo in ('bo1', 'bo3', 'bo5')),
  reminder_weekday  smallint check (reminder_weekday is null or reminder_weekday between 1 and 7),
  reminder_hour     smallint check (reminder_hour is null or reminder_hour between 0 and 23),
  status            text not null default 'planned' check (status in ('planned', 'ongoing', 'finished', 'cancelled')),
  final_place_from  smallint check (final_place_from is null or final_place_from between 1 and 512),
  final_place_to    smallint check (final_place_to is null or final_place_to between 1 and 512),
  finished_at       timestamptz,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, group_id),
  check (ends_on >= starts_on and ends_on - starts_on <= 366),
  check (format = 'league' or bracket_size is not null),
  check (kind <> 'regular' or (games_per_week is not null and reminder_weekday is not null and reminder_hour is not null)),
  check ((final_place_from is null) = (final_place_to is null) and (final_place_to is null or final_place_to >= final_place_from))
);
create index if not exists tournaments_group_idx on public.tournaments (group_id, starts_on);
create index if not exists tournaments_series_idx on public.tournaments (series_id);
create index if not exists tournaments_created_by_idx on public.tournaments (created_by);

create table if not exists public.tournament_teams (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null,
  group_id      uuid not null,
  name          text not null check (char_length(btrim(name)) between 1 and 80),
  opponent_key  text check (opponent_key is null or char_length(opponent_key) between 1 and 80),
  opgg_url      text check (opgg_url is null or (
    length(opgg_url) <= 1000
    and opgg_url ~ '^https://([a-z0-9-]+\.)*(op\.gg|blitz\.gg|u\.gg|porofessor\.gg|deeplol\.gg|mobalytics\.gg|leagueofgraphs\.com)(/|$)'
  )),
  players       jsonb not null default '[]'::jsonb check (jsonb_typeof(players) = 'array' and jsonb_array_length(players) <= 10),
  pool_name     text check (pool_name is null or char_length(pool_name) between 1 and 40),
  seed          smallint check (seed is null or seed between 1 and 512),
  created_at    timestamptz not null default now(),
  foreign key (tournament_id, group_id) references public.tournaments (id, group_id) on delete cascade
);
create index if not exists tournament_teams_tournament_idx on public.tournament_teams (tournament_id, group_id);

create table if not exists public.tournament_matches (
  id                uuid primary key default gen_random_uuid(),
  tournament_id     uuid not null,
  group_id          uuid not null,
  calendar_event_id uuid unique references public.calendar_events (id) on delete set null,
  phase             text check (phase is null or phase in ('pool', 'single', 'upper', 'lower', 'third_place', 'grand_final')),
  pool_name         text check (pool_name is null or char_length(pool_name) between 1 and 40),
  round_from_end    smallint check (round_from_end is null or round_from_end between 0 and 12),
  gf_from_lower     boolean not null default false,
  gf_reset          boolean not null default false,
  opponent_team_id  uuid references public.tournament_teams (id) on delete set null,
  bo                text not null default 'bo3' check (bo in ('bo1', 'bo3', 'bo5')),
  -- The date of a match with no slot (typed afterwards); a match with a slot reads its slot's.
  played_at         timestamptz,
  our_score         smallint check (our_score is null or our_score between 0 and 3),
  their_score       smallint check (their_score is null or their_score between 0 and 3),
  result            text check (result is null or result in ('win', 'loss', 'forfeit_win', 'forfeit_loss')),
  result_source     text check (result_source is null or result_source in ('computed', 'session_lead', 'manager')),
  result_set_by     uuid references auth.users (id) on delete set null,
  result_set_at     timestamptz,
  asked_lead_at     timestamptz,
  asked_manager_at  timestamptz,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  foreign key (tournament_id, group_id) references public.tournaments (id, group_id) on delete cascade,
  check (case when phase in ('single', 'upper', 'lower') then round_from_end is not null else round_from_end is null end),
  check ((result is null) = (result_source is null))
);
create index if not exists tournament_matches_tournament_idx on public.tournament_matches (tournament_id, group_id);
create index if not exists tournament_matches_opponent_idx on public.tournament_matches (opponent_team_id);
create index if not exists tournament_matches_open_idx on public.tournament_matches (calendar_event_id) where result is null;
create index if not exists tournament_matches_set_by_idx on public.tournament_matches (result_set_by);
create index if not exists tournament_matches_created_by_idx on public.tournament_matches (created_by);

-- The other teams' matches (optional, the manager's entry): only to draw the full bracket.
create table if not exists public.tournament_other_matches (
  id             uuid primary key default gen_random_uuid(),
  tournament_id  uuid not null,
  group_id       uuid not null,
  phase          text check (phase is null or phase in ('pool', 'single', 'upper', 'lower', 'third_place', 'grand_final')),
  pool_name      text check (pool_name is null or char_length(pool_name) between 1 and 40),
  round_from_end smallint check (round_from_end is null or round_from_end between 0 and 12),
  gf_from_lower  boolean not null default false,
  gf_reset       boolean not null default false,
  team_a_id      uuid references public.tournament_teams (id) on delete cascade,
  team_b_id      uuid references public.tournament_teams (id) on delete cascade,
  score_a        smallint check (score_a is null or score_a between 0 and 3),
  score_b        smallint check (score_b is null or score_b between 0 and 3),
  played_at      timestamptz,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  foreign key (tournament_id, group_id) references public.tournaments (id, group_id) on delete cascade,
  check (team_a_id is null or team_b_id is null or team_a_id <> team_b_id),
  check (case when phase in ('single', 'upper', 'lower') then round_from_end is not null else round_from_end is null end)
);
create index if not exists tournament_other_matches_tournament_idx on public.tournament_other_matches (tournament_id, group_id);
create index if not exists tournament_other_matches_team_a_idx on public.tournament_other_matches (team_a_id);
create index if not exists tournament_other_matches_team_b_idx on public.tournament_other_matches (team_b_id);
create index if not exists tournament_other_matches_created_by_idx on public.tournament_other_matches (created_by);

create table if not exists public.tournament_weeks (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  week_key      date not null check (extract(isodow from week_key) = 1),
  state         text not null check (state in ('reminded', 'skipped', 'scheduled')),
  at            timestamptz not null default now(),
  primary key (tournament_id, week_key)
);

-- A player's games in a tournament. Live while the tournament runs; at its end the tournament's identity and place
-- are copied in (finished_on not null), and that copy outlives the tournament and the group for the player (P8).
create table if not exists public.tournament_player_records (
  id               uuid primary key default gen_random_uuid(),
  tournament_id    uuid references public.tournaments (id) on delete set null,
  group_id         uuid references public.groups (id) on delete set null,
  player_key       text not null check (player_key ~ '^(user|guest|puuid):[A-Za-z0-9_-]{1,100}$'),
  user_id          uuid references auth.users (id) on delete cascade,
  guest_id         uuid,
  puuid            text check (puuid is null or puuid ~ '^[A-Za-z0-9_-]{20,100}$'),
  display_name     text check (display_name is null or char_length(display_name) <= 64),
  games_played     integer not null default 0 check (games_played >= 0),
  games_total      integer not null default 0 check (games_total >= 0 and games_played <= games_total),
  -- The snapshot, at the end.
  tournament_name  text check (tournament_name is null or char_length(tournament_name) <= 80),
  tournament_kind  text check (tournament_kind is null or tournament_kind in ('regular', 'oneshot')),
  color            text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path        text check (logo_path is null or char_length(logo_path) <= 200),
  group_name       text check (group_name is null or char_length(group_name) <= 120),
  place_from       smallint,
  place_to         smallint,
  finished_on      date,
  updated_at       timestamptz not null default now(),
  unique (tournament_id, player_key)
);
create index if not exists tournament_player_records_user_idx on public.tournament_player_records (user_id) where finished_on is not null;
create index if not exists tournament_player_records_group_idx on public.tournament_player_records (group_id);

create table if not exists public.user_trophy_settings (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  trophies_public boolean not null default false,
  updated_at      timestamptz not null default now()
);

-- Read-only for clients: the RPCs below write (security definer).
alter table public.tournament_series enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_teams enable row level security;
alter table public.tournament_matches enable row level security;
alter table public.tournament_other_matches enable row level security;
alter table public.tournament_weeks enable row level security;
alter table public.tournament_player_records enable row level security;
alter table public.user_trophy_settings enable row level security;
revoke all on table public.tournament_series, public.tournaments, public.tournament_teams, public.tournament_matches,
  public.tournament_other_matches, public.tournament_weeks, public.tournament_player_records, public.user_trophy_settings from public, anon, authenticated;
grant select on table public.tournament_series, public.tournaments, public.tournament_teams, public.tournament_matches,
  public.tournament_other_matches, public.tournament_weeks, public.tournament_player_records, public.user_trophy_settings to authenticated;

drop policy if exists tournament_series_select on public.tournament_series;
create policy tournament_series_select on public.tournament_series for select to authenticated using (private.group_role(group_id) is not null);
drop policy if exists tournaments_select on public.tournaments;
create policy tournaments_select on public.tournaments for select to authenticated using (private.group_role(group_id) is not null);
drop policy if exists tournament_teams_select on public.tournament_teams;
create policy tournament_teams_select on public.tournament_teams for select to authenticated using (private.group_role(group_id) is not null);
drop policy if exists tournament_matches_select on public.tournament_matches;
create policy tournament_matches_select on public.tournament_matches for select to authenticated using (private.group_role(group_id) is not null);
drop policy if exists tournament_other_matches_select on public.tournament_other_matches;
create policy tournament_other_matches_select on public.tournament_other_matches for select to authenticated using (private.group_role(group_id) is not null);
drop policy if exists tournament_weeks_select on public.tournament_weeks;
create policy tournament_weeks_select on public.tournament_weeks for select to authenticated
  using (exists (select 1 from public.tournaments t where t.id = tournament_id and private.group_role(t.group_id) is not null));
-- The group's members read its records; a player reads their own (in every group, and after leaving or its deletion).
drop policy if exists tournament_player_records_select on public.tournament_player_records;
create policy tournament_player_records_select on public.tournament_player_records for select to authenticated
  using ((group_id is not null and private.group_role(group_id) is not null) or user_id = (select auth.uid()));
drop policy if exists user_trophy_settings_select on public.user_trophy_settings;
create policy user_trophy_settings_select on public.user_trophy_settings for select to authenticated
  using (user_id = (select auth.uid()));

-- ── 2. Helpers ────────────────────────────────────────────────────────────────────────────────────────────────────

-- P1: owner, managers (the referent included), head coach.
create or replace function private.can_manage_tournaments(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_group_role(p_group, array['owner', 'manager'], p_user) or private.is_head_coach(p_group, p_user) $$;
revoke all on function private.can_manage_tournaments(uuid, uuid) from public, anon;
grant execute on function private.can_manage_tournaments(uuid, uuid) to authenticated;

-- The jobs of section 5 stay off until a migration turns them on (the app showing their notifications is out).
create or replace function private.tournament_jobs_enabled()
returns boolean language sql immutable set search_path = ''
as $$ select false $$;
revoke all on function private.tournament_jobs_enabled() from public, anon, authenticated;

-- Who gets a tournament's reminders and unanswered questions (P9): the referent manager while still a manager; else
-- the managers; else the owner.
create or replace function private.tournament_recipients(p_group uuid)
returns setof uuid language sql stable security definer set search_path = ''
as $$
  with referent as (
    select g.referent_manager as user_id from public.groups g
    where g.id = p_group and g.referent_manager is not null and private.has_group_role(p_group, array['manager'], g.referent_manager)
  ), managers as (
    select m.user_id from public.group_members m
    where m.group_id = p_group and (m.role = 'manager' or 'manager' = any (coalesce(m.staff_roles, '{}')))
  ), owners as (
    select m.user_id from public.group_members m where m.group_id = p_group and m.role = 'owner'
  )
  select user_id from referent
  union all select user_id from managers where not exists (select 1 from referent)
  union all select user_id from owners where not exists (select 1 from referent) and not exists (select 1 from managers)
$$;
revoke all on function private.tournament_recipients(uuid) from public, anon, authenticated;

-- A series' result from its counted games (the app's bracketCore.seriesResult).
create or replace function private.series_result(p_bo text, p_wins integer, p_losses integer)
returns text language sql immutable set search_path = ''
as $$
  select case
    when p_wins + p_losses > (case p_bo when 'bo1' then 1 when 'bo3' then 3 else 5 end) then 'ambiguous'
    when p_wins >= (case p_bo when 'bo1' then 1 when 'bo3' then 2 else 3 end) then 'win'
    when p_losses >= (case p_bo when 'bo1' then 1 when 'bo3' then 2 else 3 end) then 'loss'
    else 'undetermined'
  end
$$;
revoke all on function private.series_result(text, integer, integer) from public, anon, authenticated;

-- The tournament games of a match: its session's custom games (queueId 0) fetched, our side being that of the
-- roster's puuids (the side most of them are on), the result that side's win flag.
create or replace function private.tournament_match_games(p_match uuid)
returns table (game_id uuid, win boolean, our_puuids text[])
language sql stable security definer set search_path = ''
as $$
  with m as (select tm.group_id, tm.calendar_event_id from public.tournament_matches tm where tm.id = p_match),
  roster as (select w.puuid from m, private.weekly_awards_players(m.group_id) w where w.puuid is not null),
  games as (
    select g.id, g.match_json from public.team_session_games g
    join public.team_sessions s on s.id = g.session_id
    join m on s.calendar_event_id = m.calendar_event_id
    where g.status = 'fetched' and g.match_json is not null
      and coalesce(g.match_json -> 'info' ->> 'queueId', '') = '0'
  ),
  ours as (
    select gm.id as game_id, p.value ->> 'teamId' as team, p.value ->> 'puuid' as puuid, (p.value ->> 'win')::boolean as win
    from games gm
    cross join lateral jsonb_array_elements(case when jsonb_typeof(gm.match_json -> 'info' -> 'participants') = 'array'
                                                 then gm.match_json -> 'info' -> 'participants' else '[]'::jsonb end) p(value)
    where p.value ->> 'puuid' in (select puuid from roster)
  ),
  side as (
    select distinct on (game_id) game_id, team from ours group by game_id, team order by game_id, count(*) desc, team
  )
  select o.game_id, bool_or(o.win), array_agg(o.puuid order by o.puuid)
  from ours o join side s on s.game_id = o.game_id and s.team = o.team
  group by o.game_id
$$;
revoke all on function private.tournament_match_games(uuid) from public, anon, authenticated;

-- Wins, losses and the state of a match from its games.
create or replace function private.tournament_match_tally(p_match uuid)
returns table (wins integer, losses integer, state text)
language sql stable security definer set search_path = ''
as $$
  select count(*) filter (where g.win)::int, count(*) filter (where not g.win)::int,
         private.series_result((select bo from public.tournament_matches where id = p_match),
                               count(*) filter (where g.win)::int, count(*) filter (where not g.win)::int)
  from private.tournament_match_games(p_match) g
$$;
revoke all on function private.tournament_match_tally(uuid) from public, anon, authenticated;

-- The players' games in a tournament still running: games played on our side / the team's games. Members by their
-- verified puuid, guests by theirs, anyone else of the roster by puuid. A finished tournament is not touched.
create or replace function private.refresh_tournament_records(p_tournament uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_group uuid;
  v_status text;
  v_total integer;
  v_puuids text[];
begin
  select group_id, status into v_group, v_status from public.tournaments where id = p_tournament;
  if v_group is null or v_status = 'finished' then return; end if;
  select count(distinct g.game_id)::int, coalesce(array_agg(distinct p.puuid), '{}')
    into v_total, v_puuids
  from public.tournament_matches m
  cross join lateral private.tournament_match_games(m.id) g
  cross join lateral unnest(g.our_puuids) p(puuid)
  where m.tournament_id = p_tournament;
  -- Cyber T1: a member who left the roster mid-tournament keeps the games counted while they were in it (their record
  -- stays as it was); only the records of nobody, or with no game, go.
  delete from public.tournament_player_records r
  where r.tournament_id = p_tournament and not (r.puuid = any (v_puuids)) and (r.user_id is null or r.games_played = 0);
  insert into public.tournament_player_records as r
    (tournament_id, group_id, player_key, user_id, guest_id, puuid, display_name, games_played, games_total, updated_at)
  with t as (
    select g.game_id, p.puuid
    from public.tournament_matches m
    cross join lateral private.tournament_match_games(m.id) g
    cross join lateral unnest(g.our_puuids) p(puuid)
    where m.tournament_id = p_tournament
  )
  select p_tournament, v_group,
         case when mem.user_id is not null then 'user:' || mem.user_id::text
              when gst.id is not null then 'guest:' || gst.id::text
              else 'puuid:' || t.puuid end,
         mem.user_id, case when mem.user_id is null then gst.id end, t.puuid,
         left(coalesce(mem.display_name, gst.display_name, split_part(mem.riot_id, '#', 1)), 64),
         count(distinct t.game_id)::int, v_total, now()
  from t
  left join public.group_members mem on mem.group_id = v_group and mem.puuid = t.puuid and mem.puuid_status = 'verified'
  left join public.group_guest_players gst on gst.group_id = v_group and gst.puuid = t.puuid and gst.merged_user_id is null
  group by t.puuid, mem.user_id, mem.display_name, mem.riot_id, gst.id, gst.display_name
  on conflict (tournament_id, player_key) do update
    set games_played = excluded.games_played, games_total = excluded.games_total, display_name = excluded.display_name,
        puuid = excluded.puuid, updated_at = now();
  update public.tournament_player_records set games_total = v_total, updated_at = now()
  where tournament_id = p_tournament and games_total <> v_total;
end;
$$;
revoke all on function private.refresh_tournament_records(uuid) from public, anon, authenticated;

-- Applies a determined result (the result is still unknown), and refreshes the records. Answers the state.
create or replace function private.apply_computed_result(p_match uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_wins integer;
  v_losses integer;
  v_state text;
  v_tournament uuid;
begin
  select t.wins, t.losses, t.state into v_wins, v_losses, v_state from private.tournament_match_tally(p_match) t;
  if v_state in ('win', 'loss') then
    update public.tournament_matches
    set result = v_state, our_score = least(v_wins, 3), their_score = least(v_losses, 3),
        result_source = 'computed', result_set_by = null, result_set_at = now()
    where id = p_match and result is null
    returning tournament_id into v_tournament;
    if v_tournament is not null then perform private.refresh_tournament_records(v_tournament); end if;
  end if;
  return v_state;
end;
$$;
revoke all on function private.apply_computed_result(uuid) from public, anon, authenticated;

-- The snapshot of a finished tournament: an unfinished one leaves nothing; a finished one keeps its players' copies
-- (the guests' and the puuid-only ones have nobody to keep them).
create or replace function private.tournaments_forget_records()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.tournament_player_records
  where tournament_id = old.id and (finished_on is null or user_id is null);
  return old;
end;
$$;
revoke all on function private.tournaments_forget_records() from public, anon, authenticated;
drop trigger if exists tournaments_forget_records on public.tournaments;
create trigger tournaments_forget_records before delete on public.tournaments
  for each row execute function private.tournaments_forget_records();

-- Cyber T4: volatile (it raises), so it is never folded or skipped by the planner.
create or replace function private.forbid_unless(p_ok boolean)
returns void language plpgsql volatile set search_path = ''
as $$ begin if not coalesce(p_ok, false) then raise exception 'FORBIDDEN' using errcode = '42501'; end if; end; $$;
revoke all on function private.forbid_unless(boolean) from public, anon, authenticated;

-- ── 3. RPCs (all security definer, search_path '', granted to authenticated only) ────────────────────────────────

-- A saved name (P12: name and color; a logo only when the staff has one). p_series null: a new one.
create or replace function public.save_tournament_series(p_group uuid, p_series uuid, p_name text, p_color text, p_logo_path text default null)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_id uuid;
begin
  perform private.forbid_unless(private.can_manage_tournaments(p_group));
  if p_logo_path is not null and p_logo_path not like p_group::text || '/tournaments/%' then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  begin
    if p_series is null then
      -- Cyber T3: a cap per group / tournament.
      if (select count(*) from public.tournament_series where group_id = p_group) >= 100 then raise exception 'LIMIT' using errcode = 'P0001'; end if;
      insert into public.tournament_series (group_id, name, color, logo_path, created_by)
      values (p_group, btrim(p_name), coalesce(p_color, '#c8aa6e'), p_logo_path, (select auth.uid())) returning id into v_id;
    else
      update public.tournament_series set name = btrim(p_name), color = coalesce(p_color, color), logo_path = p_logo_path
      where id = p_series and group_id = p_group returning id into v_id;
      if v_id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    end if;
  exception
    when unique_violation then raise exception 'DUPLICATE' using errcode = '23505';
    when check_violation or not_null_violation then raise exception 'INVALID' using errcode = '22023';
  end;
  return v_id;
end;
$$;

create or replace function public.delete_tournament_series(p_series uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_group uuid;
begin
  select group_id into v_group from public.tournament_series where id = p_series;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  delete from public.tournament_series where id = p_series;
end;
$$;

-- A tournament. p: { series_id?, name, color?, logo_path?, kind, format, bracket_size?, grand_final_reset?,
-- third_place_match?, starts_on, ends_on, games_per_week?, default_bo?, reminder_weekday?, reminder_hour?, status? }.
-- A saved series gives its name, color and logo when the tournament sends none. « finished » goes through
-- finish_tournament.
create or replace function public.save_tournament(p_group uuid, p_tournament uuid, p jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_series public.tournament_series;
  v_status text := coalesce(p ->> 'status', 'planned');
begin
  perform private.forbid_unless(private.can_manage_tournaments(p_group));
  if p is null or jsonb_typeof(p) <> 'object' or v_status not in ('planned', 'ongoing', 'cancelled') then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  if p ? 'series_id' and p ->> 'series_id' is not null then
    select * into v_series from public.tournament_series where id = (p ->> 'series_id')::uuid and group_id = p_group;
    if v_series.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  end if;
  if p ->> 'logo_path' is not null and p ->> 'logo_path' not like p_group::text || '/tournaments/%' then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  begin
    if p_tournament is null then
      -- Cyber T3: a cap per group / tournament.
      if (select count(*) from public.tournaments where group_id = p_group) >= 300 then raise exception 'LIMIT' using errcode = 'P0001'; end if;
      insert into public.tournaments (group_id, series_id, name, color, logo_path, kind, format, bracket_size, grand_final_reset,
        third_place_match, starts_on, ends_on, games_per_week, default_bo, reminder_weekday, reminder_hour, status, created_by)
      values (p_group, v_series.id, btrim(coalesce(p ->> 'name', v_series.name)), coalesce(p ->> 'color', v_series.color, '#c8aa6e'),
        coalesce(p ->> 'logo_path', v_series.logo_path), p ->> 'kind', p ->> 'format', (p ->> 'bracket_size')::smallint,
        coalesce((p ->> 'grand_final_reset')::boolean, false), coalesce((p ->> 'third_place_match')::boolean, false),
        (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, (p ->> 'games_per_week')::smallint, coalesce(p ->> 'default_bo', 'bo3'),
        (p ->> 'reminder_weekday')::smallint, (p ->> 'reminder_hour')::smallint, v_status, (select auth.uid()))
      returning id into v_id;
    else
      update public.tournaments set
        series_id = v_series.id, name = btrim(coalesce(p ->> 'name', v_series.name)), color = coalesce(p ->> 'color', v_series.color, color),
        logo_path = coalesce(p ->> 'logo_path', v_series.logo_path), kind = p ->> 'kind', format = p ->> 'format',
        bracket_size = (p ->> 'bracket_size')::smallint, grand_final_reset = coalesce((p ->> 'grand_final_reset')::boolean, false),
        third_place_match = coalesce((p ->> 'third_place_match')::boolean, false), starts_on = (p ->> 'starts_on')::date,
        ends_on = (p ->> 'ends_on')::date, games_per_week = (p ->> 'games_per_week')::smallint,
        default_bo = coalesce(p ->> 'default_bo', default_bo), reminder_weekday = (p ->> 'reminder_weekday')::smallint,
        reminder_hour = (p ->> 'reminder_hour')::smallint,
        -- A finished tournament is reopened only by saving it again (its snapshot is redone at the next finish).
        status = v_status, final_place_from = case when v_status = 'cancelled' then null else final_place_from end,
        final_place_to = case when v_status = 'cancelled' then null else final_place_to end, updated_at = now()
      where id = p_tournament and group_id = p_group
      returning id into v_id;
      if v_id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      -- Reopened: the players' copies wait for the next finish_tournament.
      update public.tournament_player_records set finished_on = null, place_from = null, place_to = null, updated_at = now()
      where tournament_id = v_id and finished_on is not null;
    end if;
  exception
    when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format
      or datetime_field_overflow or numeric_value_out_of_range then
      raise exception 'INVALID' using errcode = '22023';
  end;
  return v_id;
end;
$$;

create or replace function public.delete_tournament(p_tournament uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_group uuid;
begin
  select group_id into v_group from public.tournaments where id = p_tournament;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  delete from public.tournaments where id = p_tournament;
end;
$$;

-- The reminder's day and hour (P9: the referent manager sets them; the tournament's managers too).
create or replace function public.set_tournament_reminder(p_tournament uuid, p_weekday integer, p_hour integer)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_group uuid;
begin
  select group_id into v_group from public.tournaments where id = p_tournament;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  if p_weekday is null or p_weekday not between 1 and 7 or p_hour is null or p_hour not between 0 and 23 then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  update public.tournaments set reminder_weekday = p_weekday, reminder_hour = p_hour, updated_at = now() where id = p_tournament;
end;
$$;

-- A team of the tournament. p: { name, opponent_key?, opgg_url?, players: [{ riotId, role }] (10 at most), pool_name?, seed? }.
create or replace function public.save_tournament_team(p_tournament uuid, p_team uuid, p jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_group uuid;
  v_id uuid;
begin
  select group_id into v_group from public.tournaments where id = p_tournament;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(coalesce(p -> 'players', '[]'::jsonb)) <> 'array'
     or exists (
       select 1 from jsonb_array_elements(coalesce(p -> 'players', '[]'::jsonb)) e
       where jsonb_typeof(e) <> 'object'
          or not coalesce((e ->> 'riotId') ~ '^[^#]{1,32}#[^#]{1,8}$', false)
          or coalesce(e ->> 'role', '') not in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'SUB')
     ) then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  begin
    if p_team is null then
      -- Cyber T3: a cap per group / tournament.
      if (select count(*) from public.tournament_teams where tournament_id = p_tournament) >= 128 then raise exception 'LIMIT' using errcode = 'P0001'; end if;
      insert into public.tournament_teams (tournament_id, group_id, name, opponent_key, opgg_url, players, pool_name, seed)
      values (p_tournament, v_group, btrim(p ->> 'name'), nullif(btrim(p ->> 'opponent_key'), ''), nullif(btrim(p ->> 'opgg_url'), ''),
        (select coalesce(jsonb_agg(jsonb_build_object('riotId', btrim(e ->> 'riotId'), 'role', e ->> 'role')), '[]'::jsonb)
         from jsonb_array_elements(coalesce(p -> 'players', '[]'::jsonb)) e),
        nullif(btrim(p ->> 'pool_name'), ''), (p ->> 'seed')::smallint)
      returning id into v_id;
    else
      update public.tournament_teams set name = btrim(p ->> 'name'), opponent_key = nullif(btrim(p ->> 'opponent_key'), ''),
        opgg_url = nullif(btrim(p ->> 'opgg_url'), ''),
        players = (select coalesce(jsonb_agg(jsonb_build_object('riotId', btrim(e ->> 'riotId'), 'role', e ->> 'role')), '[]'::jsonb)
                   from jsonb_array_elements(coalesce(p -> 'players', '[]'::jsonb)) e),
        pool_name = nullif(btrim(p ->> 'pool_name'), ''), seed = (p ->> 'seed')::smallint
      where id = p_team and tournament_id = p_tournament returning id into v_id;
      if v_id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    end if;
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'INVALID' using errcode = '22023';
  end;
  return v_id;
end;
$$;

create or replace function public.delete_tournament_team(p_team uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_group uuid;
begin
  select group_id into v_group from public.tournament_teams where id = p_team;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  delete from public.tournament_teams where id = p_team;
end;
$$;

-- A match of ours. p: { calendar_event_id?, phase?, pool_name?, round_from_end?, gf_from_lower?, gf_reset?,
-- opponent_team_id?, bo? }. The slot must be a « Tournoi » slot of the group; linking it marks its week scheduled.
create or replace function public.save_tournament_match(p_tournament uuid, p_match uuid, p jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_t public.tournaments;
  v_id uuid;
  v_event uuid;
  v_opponent uuid;
  v_starts timestamptz;
begin
  select * into v_t from public.tournaments where id = p_tournament;
  if v_t.id is null or private.group_role(v_t.group_id) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_t.group_id));
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'INVALID' using errcode = '22023'; end if;
  begin
    v_event := (p ->> 'calendar_event_id')::uuid;
    v_opponent := (p ->> 'opponent_team_id')::uuid;
  exception when invalid_text_representation then raise exception 'INVALID' using errcode = '22023';
  end;
  if v_event is not null then
    select starts_at into v_starts from public.calendar_events where id = v_event and group_id = v_t.group_id and kind = 'tournament';
    if v_starts is null then raise exception 'INVALID' using errcode = '22023'; end if;
  end if;
  if v_opponent is not null and not exists (select 1 from public.tournament_teams where id = v_opponent and tournament_id = p_tournament) then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  begin
    if p_match is null then
      -- Cyber T3: a cap per group / tournament.
      if (select count(*) from public.tournament_matches where tournament_id = p_tournament) >= 128 then raise exception 'LIMIT' using errcode = 'P0001'; end if;
      insert into public.tournament_matches (tournament_id, group_id, calendar_event_id, phase, pool_name, round_from_end,
        gf_from_lower, gf_reset, opponent_team_id, bo, played_at, created_by)
      values (p_tournament, v_t.group_id, v_event, p ->> 'phase', nullif(btrim(p ->> 'pool_name'), ''), (p ->> 'round_from_end')::smallint,
        coalesce((p ->> 'gf_from_lower')::boolean, false), coalesce((p ->> 'gf_reset')::boolean, false), v_opponent,
        coalesce(p ->> 'bo', v_t.default_bo), (p ->> 'played_at')::timestamptz, (select auth.uid()))
      returning id into v_id;
    else
      update public.tournament_matches set calendar_event_id = v_event, phase = p ->> 'phase',
        pool_name = nullif(btrim(p ->> 'pool_name'), ''), round_from_end = (p ->> 'round_from_end')::smallint,
        gf_from_lower = coalesce((p ->> 'gf_from_lower')::boolean, false), gf_reset = coalesce((p ->> 'gf_reset')::boolean, false),
        opponent_team_id = v_opponent, bo = coalesce(p ->> 'bo', bo), played_at = (p ->> 'played_at')::timestamptz
      where id = p_match and tournament_id = p_tournament returning id into v_id;
      if v_id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    end if;
  exception
    when unique_violation then raise exception 'DUPLICATE' using errcode = '23505';
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
      or invalid_datetime_format or datetime_field_overflow then
      raise exception 'INVALID' using errcode = '22023';
  end;
  if v_starts is not null then
    insert into public.tournament_weeks (tournament_id, week_key, state)
    values (p_tournament, (date_trunc('week', v_starts at time zone 'Europe/Paris'))::date, 'scheduled')
    on conflict (tournament_id, week_key) do update set state = 'scheduled', at = now();
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_tournament_match(p_match uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_group uuid;
  v_tournament uuid;
begin
  select group_id, tournament_id into v_group, v_tournament from public.tournament_matches where id = p_match;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  delete from public.tournament_matches where id = p_match;
  perform private.refresh_tournament_records(v_tournament);
end;
$$;

-- A match's result. The tournament's managers set or clear it at any time; the session's responsible (or the slot's
-- creator when the session has none) answers it while it is unknown. p_result: win, loss, forfeit_win, forfeit_loss,
-- or null (clear: managers only).
create or replace function public.set_tournament_match_result(p_match uuid, p_result text, p_our integer default null, p_their integer default null)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_m public.tournament_matches;
  v_manager boolean;
  v_lead boolean;
begin
  select * into v_m from public.tournament_matches where id = p_match for update;
  if v_uid is null or v_m.id is null or private.group_role(v_m.group_id, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  v_manager := private.can_manage_tournaments(v_m.group_id, v_uid);
  v_lead := v_m.result is null and p_result is not null and exists (
    select 1 from public.calendar_events e
    left join public.team_sessions s on s.calendar_event_id = e.id
    where e.id = v_m.calendar_event_id
      and (v_uid = any (coalesce(s.responsible_user_ids, '{}')) or (coalesce(cardinality(s.responsible_user_ids), 0) = 0 and e.created_by = v_uid))
  );
  perform private.forbid_unless(v_manager or v_lead);
  if p_result is not null and p_result not in ('win', 'loss', 'forfeit_win', 'forfeit_loss') then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  begin
    update public.tournament_matches set
      result = p_result,
      our_score = case when p_result is null then null else p_our end,
      their_score = case when p_result is null then null else p_their end,
      result_source = case when p_result is null then null when v_manager then 'manager' else 'session_lead' end,
      result_set_by = case when p_result is null then null else v_uid end,
      result_set_at = case when p_result is null then null else now() end
    where id = p_match;
  exception when check_violation then raise exception 'INVALID' using errcode = '22023';
  end;
  perform private.refresh_tournament_records(v_m.tournament_id);
end;
$$;

-- « Recalculer »: the result from the session's games, applied when it is determined and still unknown.
create or replace function public.compute_tournament_match_result(p_match uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_group uuid;
  v_wins integer;
  v_losses integer;
  v_state text;
begin
  select group_id into v_group from public.tournament_matches where id = p_match;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  v_state := private.apply_computed_result(p_match);
  select t.wins, t.losses into v_wins, v_losses from private.tournament_match_tally(p_match) t;
  return jsonb_build_object('wins', v_wins, 'losses', v_losses, 'state', v_state);
end;
$$;

-- « Non » to the weekly reminder: nothing this week (p_week: its Monday, Europe/Paris; today's week when null).
create or replace function public.skip_tournament_week(p_tournament uuid, p_week date default null)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_group uuid;
  v_week date := coalesce(p_week, (date_trunc('week', now() at time zone 'Europe/Paris'))::date);
begin
  select group_id into v_group from public.tournaments where id = p_tournament;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  if extract(isodow from v_week) <> 1 then raise exception 'INVALID' using errcode = '22023'; end if;
  insert into public.tournament_weeks (tournament_id, week_key, state) values (p_tournament, v_week, 'skipped')
  on conflict (tournament_id, week_key) do update set state = 'skipped', at = now() where public.tournament_weeks.state <> 'scheduled';
end;
$$;

-- The end: the final place (the engine's or the manager's), the records refreshed once more, then frozen with the
-- tournament's identity (P8). Called again, it corrects the place.
create or replace function public.finish_tournament(p_tournament uuid, p_place_from integer, p_place_to integer default null)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_t public.tournaments;
  v_group_name text;
begin
  select * into v_t from public.tournaments where id = p_tournament for update;
  if v_t.id is null or private.group_role(v_t.group_id) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_t.group_id));
  if p_place_from is null or p_place_from not between 1 and 512 or coalesce(p_place_to, p_place_from) < p_place_from
     or coalesce(p_place_to, p_place_from) > 512 then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  if v_t.status <> 'finished' then perform private.refresh_tournament_records(p_tournament); end if;
  update public.tournaments set status = 'finished', final_place_from = p_place_from, final_place_to = coalesce(p_place_to, p_place_from),
    finished_at = coalesce(finished_at, now()), updated_at = now()
  where id = p_tournament;
  select name into v_group_name from public.groups where id = v_t.group_id;
  update public.tournament_player_records set
    tournament_name = v_t.name, tournament_kind = v_t.kind, color = v_t.color, logo_path = v_t.logo_path,
    group_name = left(v_group_name, 120), place_from = p_place_from, place_to = coalesce(p_place_to, p_place_from),
    finished_on = (coalesce(v_t.finished_at, now()) at time zone 'Europe/Paris')::date, updated_at = now()
  where tournament_id = p_tournament;
end;
$$;

-- P11: my trophy room public to every signed-in user, or not (off by default).
create or replace function public.set_my_trophies_public(p_public boolean)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or p_public is null then raise exception 'INVALID' using errcode = '22023'; end if;
  insert into public.user_trophy_settings (user_id, trophies_public, updated_at) values (v_uid, p_public, now())
  on conflict (user_id) do update set trophies_public = excluded.trophies_public, updated_at = now();
  return p_public;
end;
$$;

-- A player's trophy room (P11): the player, a member of one of their groups, or any signed-in user when they made it
-- public. Only finished tournaments, from the snapshot. FORBIDDEN otherwise (the screen says « palmarès privé »).
create or replace function public.get_player_trophies(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not (
    p_user = v_uid
    or exists (
      select 1 from public.group_members a join public.group_members b on b.group_id = a.group_id
      where a.user_id = v_uid and b.user_id = p_user
    )
    or exists (select 1 from public.user_trophy_settings s where s.user_id = p_user and s.trophies_public)
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'tournamentName', r.tournament_name, 'kind', r.tournament_kind, 'color', r.color, 'logoPath', r.logo_path,
      'groupName', r.group_name, 'placeFrom', r.place_from, 'placeTo', r.place_to, 'finishedOn', r.finished_on,
      'gamesPlayed', r.games_played, 'gamesTotal', r.games_total
    ) order by r.finished_on desc, r.tournament_name)
    from public.tournament_player_records r
    where r.user_id = p_user and r.finished_on is not null
  ), '[]'::jsonb);
end;
$$;

-- Another teams' match (optional). p: { phase?, pool_name?, round_from_end?, gf_from_lower?, gf_reset?, team_a_id?,
-- team_b_id?, score_a?, score_b?, played_at? }. Both teams belong to the tournament. 512 at most a tournament.
create or replace function public.save_tournament_other_match(p_tournament uuid, p_match uuid, p jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_group uuid;
  v_id uuid;
  v_a uuid;
  v_b uuid;
begin
  select group_id into v_group from public.tournaments where id = p_tournament;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'INVALID' using errcode = '22023'; end if;
  begin
    v_a := (p ->> 'team_a_id')::uuid;
    v_b := (p ->> 'team_b_id')::uuid;
  exception when invalid_text_representation then raise exception 'INVALID' using errcode = '22023';
  end;
  if (v_a is not null and not exists (select 1 from public.tournament_teams where id = v_a and tournament_id = p_tournament))
     or (v_b is not null and not exists (select 1 from public.tournament_teams where id = v_b and tournament_id = p_tournament)) then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  begin
    if p_match is null then
      if (select count(*) from public.tournament_other_matches where tournament_id = p_tournament) >= 512 then
        raise exception 'LIMIT' using errcode = 'P0001';
      end if;
      insert into public.tournament_other_matches (tournament_id, group_id, phase, pool_name, round_from_end, gf_from_lower, gf_reset,
        team_a_id, team_b_id, score_a, score_b, played_at, created_by)
      values (p_tournament, v_group, p ->> 'phase', nullif(btrim(p ->> 'pool_name'), ''), (p ->> 'round_from_end')::smallint,
        coalesce((p ->> 'gf_from_lower')::boolean, false), coalesce((p ->> 'gf_reset')::boolean, false), v_a, v_b,
        (p ->> 'score_a')::smallint, (p ->> 'score_b')::smallint, (p ->> 'played_at')::timestamptz, (select auth.uid()))
      returning id into v_id;
    else
      update public.tournament_other_matches set phase = p ->> 'phase', pool_name = nullif(btrim(p ->> 'pool_name'), ''),
        round_from_end = (p ->> 'round_from_end')::smallint, gf_from_lower = coalesce((p ->> 'gf_from_lower')::boolean, false),
        gf_reset = coalesce((p ->> 'gf_reset')::boolean, false), team_a_id = v_a, team_b_id = v_b,
        score_a = (p ->> 'score_a')::smallint, score_b = (p ->> 'score_b')::smallint, played_at = (p ->> 'played_at')::timestamptz
      where id = p_match and tournament_id = p_tournament returning id into v_id;
      if v_id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    end if;
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
      or invalid_datetime_format or datetime_field_overflow then
      raise exception 'INVALID' using errcode = '22023';
  end;
  return v_id;
end;
$$;

create or replace function public.delete_tournament_other_match(p_match uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_group uuid;
begin
  select group_id into v_group from public.tournament_other_matches where id = p_match;
  if v_group is null or private.group_role(v_group) is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.forbid_unless(private.can_manage_tournaments(v_group));
  delete from public.tournament_other_matches where id = p_match;
end;
$$;

do $grants$
declare f text;
begin
  foreach f in array array[
    'public.save_tournament_series(uuid, uuid, text, text, text)', 'public.delete_tournament_series(uuid)',
    'public.save_tournament(uuid, uuid, jsonb)', 'public.delete_tournament(uuid)', 'public.set_tournament_reminder(uuid, integer, integer)',
    'public.save_tournament_team(uuid, uuid, jsonb)', 'public.delete_tournament_team(uuid)',
    'public.save_tournament_match(uuid, uuid, jsonb)', 'public.delete_tournament_match(uuid)',
    'public.save_tournament_other_match(uuid, uuid, jsonb)', 'public.delete_tournament_other_match(uuid)',
    'public.set_tournament_match_result(uuid, text, integer, integer)', 'public.compute_tournament_match_result(uuid)',
    'public.skip_tournament_week(uuid, date)', 'public.finish_tournament(uuid, integer, integer)',
    'public.set_my_trophies_public(boolean)', 'public.get_player_trophies(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$grants$;

-- ── 4. Notifications ──────────────────────────────────────────────────────────────────────────────────────────────

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'review_comment', 'objective_assigned', 'scrim_created', 'scrim_updated', 'scrim_reminder_24h', 'scrim_reminder_1h',
  'player_inactive', 'task_assigned', 'objective_overdue', 'wellbeing_alert', 'mention', 'review_pending',
  'scrim_low_availability', 'scrim_availability_missing', 'dev_plan_period_ending', 'weekly_load_alert',
  'calendar_event_request', 'event_declined', 'event_confirmed', 'staff_roles_changed', 'member_staff_roles_changed',
  'dossier_published', 'event_response_reminder',
  'event_request_accepted', 'event_request_declined',
  'tournament_week_reminder', 'tournament_result_question'
]));

-- ── 5. Jobs (hourly, OFF until private.tournament_jobs_enabled answers true) ─────────────────────────────────────

-- « Match de [nom] cette semaine ? » on the day and hour the referent manager chose (P9), unless the week already has
-- the tournament's slot, or was answered (reminded / skipped / scheduled).
create or replace function public.run_tournament_reminders()
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamp := now() at time zone 'Europe/Paris';
  v_week date := (date_trunc('week', now() at time zone 'Europe/Paris'))::date;
  v_from timestamptz := ((date_trunc('week', now() at time zone 'Europe/Paris'))::timestamp at time zone 'Europe/Paris');
  v_sent integer := 0;
  t record;
  r uuid;
begin
  if not private.tournament_jobs_enabled() then return 0; end if;
  for t in
    select * from public.tournaments
    where kind = 'regular' and status in ('planned', 'ongoing')
      and v_now::date between starts_on and ends_on
      and reminder_weekday = extract(isodow from v_now) and reminder_hour <= extract(hour from v_now)
      and not exists (select 1 from public.tournament_weeks w where w.tournament_id = tournaments.id and w.week_key = v_week)
  loop
    if exists (
      select 1 from public.tournament_matches m join public.calendar_events e on e.id = m.calendar_event_id
      where m.tournament_id = t.id and e.starts_at >= v_from and e.starts_at < v_from + interval '7 days'
    ) then
      insert into public.tournament_weeks (tournament_id, week_key, state) values (t.id, v_week, 'scheduled') on conflict do nothing;
      continue;
    end if;
    insert into public.tournament_weeks (tournament_id, week_key, state) values (t.id, v_week, 'reminded') on conflict do nothing;
    for r in select private.tournament_recipients(t.group_id) loop
      perform private.notify(r, 'tournament_week_reminder',
        jsonb_build_object('groupId', t.group_id, 'tournamentId', t.id, 'name', t.name, 'weekKey', v_week,
                           'gamesPerWeek', t.games_per_week, 'bo', t.default_bo),
        '/management?tab=planning');
      v_sent := v_sent + 1;
    end loop;
  end loop;
  return v_sent;
end;
$$;

-- The results still unknown once their slot ended: computed when the games say it; else the question to the
-- session's responsible (at the session's end; the next day at 10:00 when it ended at 23:00 or later, P7), then 24 h
-- later to the referent manager (else the managers, else the owner).
create or replace function public.run_tournament_result_questions()
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sent integer := 0;
  m record;
  v_end timestamptz;
  v_ask timestamptz;
  v_state text;
  r uuid;
  v_data jsonb;
begin
  if not private.tournament_jobs_enabled() then return 0; end if;
  for m in
    select tm.id, tm.group_id, tm.tournament_id, tm.asked_lead_at, tm.asked_manager_at, t.name,
           e.ends_at, e.created_by, e.starts_at, s.status as session_status, s.ended_at, s.responsible_user_ids,
           tt.name as opponent
    from public.tournament_matches tm
    join public.tournaments t on t.id = tm.tournament_id and t.status in ('planned', 'ongoing')
    join public.calendar_events e on e.id = tm.calendar_event_id
    left join public.team_sessions s on s.calendar_event_id = e.id
    left join public.tournament_teams tt on tt.id = tm.opponent_team_id
    where tm.result is null and e.ends_at < now() and e.ends_at > now() - interval '30 days'
  loop
    v_state := private.apply_computed_result(m.id);
    if v_state in ('win', 'loss') then continue; end if;
    v_data := jsonb_build_object('groupId', m.group_id, 'tournamentId', m.tournament_id, 'matchId', m.id, 'name', m.name,
                                 'opponent', coalesce(m.opponent, ''), 'startsAt', m.starts_at);
    if m.asked_lead_at is null then
      -- A session still live waits for its end; without a session, the slot's end.
      if m.session_status is not null and m.session_status <> 'ended' then continue; end if;
      v_end := coalesce(m.ended_at, m.ends_at);
      v_ask := case when extract(hour from v_end at time zone 'Europe/Paris') >= 23
                    then ((((v_end at time zone 'Europe/Paris')::date + 1)::timestamp + interval '10 hours') at time zone 'Europe/Paris')
                    else v_end end;
      if now() < v_ask then continue; end if;
      for r in
        select unnest(m.responsible_user_ids) where coalesce(cardinality(m.responsible_user_ids), 0) > 0
        union select m.created_by where coalesce(cardinality(m.responsible_user_ids), 0) = 0 and m.created_by is not null
      loop
        perform private.notify(r, 'tournament_result_question', v_data, '/management?tab=planning');
        v_sent := v_sent + 1;
      end loop;
      update public.tournament_matches set asked_lead_at = now() where id = m.id;
    elsif m.asked_manager_at is null and m.asked_lead_at < now() - interval '24 hours' then
      for r in select private.tournament_recipients(m.group_id) loop
        perform private.notify(r, 'tournament_result_question', v_data, '/management?tab=planning');
        v_sent := v_sent + 1;
      end loop;
      update public.tournament_matches set asked_manager_at = now() where id = m.id;
    end if;
  end loop;
  return v_sent;
end;
$$;
revoke all on function public.run_tournament_reminders() from public, anon, authenticated;
revoke all on function public.run_tournament_result_questions() from public, anon, authenticated;

-- Scheduled where pg_cron exists (the jobs return at once while they are off).
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('tournament-reminders', '5 * * * *', 'select public.run_tournament_reminders()');
    perform cron.schedule('tournament-result-questions', '35 * * * *', 'select public.run_tournament_result_questions()');
  end if;
end
$cron$;
