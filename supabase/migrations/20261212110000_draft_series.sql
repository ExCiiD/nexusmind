-- 12/12/2026 (Drafter Ascend, lot 2: SPEC_DRAFTER_11-12.md, 8 and 2.1). NOT APPLIED: Cyber review of lots 1 and 2,
-- then the user's go (first deployment, end of lot 4). Rollback: supabase/rollback/20261212110000_rollback.sql.
-- Tests: scripts/test-draft-series.mjs. Additive only: two new tables, two nullable columns on draft_log, four
-- functions. Nothing existing changes behaviour. Every definer function pins search_path = ''. Re-runnable.
--
-- What it adds
--   1. public.draft_series: one row per series (the games played against one opponent during an event). Team A is the
--      Ascend group that creates it. Team B is the opponent: a plain name today, and team_b_group_id (null for now)
--      is kept for the later case of two Ascend teams (spec 7). The current holder is holder_a_user_id.
--   2. public.draft_series_games: one row per game of a series (side, match id, result). Written by later lots only.
--   3. draft_log.series_id and draft_log.game_number, both nullable, so lot 6 can file a game under its series.
--   4. private.is_confirmed_group_member(group, user): confirmed means the account has a confirmed e-mail
--      (auth.users.email_confirmed_at) and a row in group_members, whatever the role (player or staff, any of the
--      roles of the structures lot). It reads group_members directly and NOT private.group_role, because group_role
--      answers for the DevAdmin view of a group and an app admin who looks at a group is not one of its members.
--   5. public.create_draft_series(event, options): a confirmed member of the event's group opens a series.
--      At most 20 series per day (UTC) and per group.
--   6. public.draft_member_check(series, team): is the CALLER a confirmed member of the group of that team? The
--      worker calls it with the JWT of the person to check (spec 4.2), so there is no uid argument to probe others.
--   7. public.set_draft_holder(series, user): the worker records the current holder after a hand-over (spec 5.4).
--      Service role only. The new holder must be a confirmed member of group A.
-- The series id is generated here (16 URL-safe characters, the format the worker accepts in its routes).

-- 1. Confirmed member ------------------------------------------------------------------------------------------------

create or replace function private.is_confirmed_group_member(p_group uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_group is not null and p_user is not null and exists (
    select 1
      from public.group_members m
      join auth.users u on u.id = m.user_id
     where m.group_id = p_group and m.user_id = p_user
       and u.email_confirmed_at is not null)
$$;
revoke all on function private.is_confirmed_group_member(uuid, uuid) from public, anon;
grant execute on function private.is_confirmed_group_member(uuid, uuid) to authenticated, service_role;

-- 2. The series -------------------------------------------------------------------------------------------------------

create table if not exists public.draft_series (
  id                 text primary key check (id ~ '^[A-Za-z0-9_-]{8,32}$'),
  team_a_group_id    uuid not null references public.groups (id) on delete cascade,
  team_b_group_id    uuid references public.groups (id) on delete set null,
  event_id           uuid references public.calendar_events (id) on delete set null,
  session_id         uuid references public.team_sessions (id) on delete set null,
  holder_a_user_id   uuid references auth.users (id) on delete set null,
  holder_b_user_id   uuid references auth.users (id) on delete set null,
  created_by         uuid references auth.users (id) on delete set null,
  format             text not null check (format in ('bo1', 'bo3', 'bo5', 'libre')),
  games              int check (games is null or games between 1 and 7),
  fearless           text not null check (fearless in ('complet', 'souple', 'aucun')),
  timer_sec          int check (timer_sec is null or timer_sec between 20 and 60),
  penalties_proposed boolean not null default false,
  side_a_game1       text not null check (side_a_game1 in ('blue', 'red')),
  team_a_name        text not null check (length(team_a_name) between 1 and 40),
  team_b_name        text not null check (length(team_b_name) between 1 and 40),
  status             text not null default 'open' check (status in ('open', 'ended')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  ended_at           timestamptz,
  check ((format = 'libre') = (games is not null))
);
create index if not exists draft_series_group_day_idx on public.draft_series (team_a_group_id, created_at desc);
create index if not exists draft_series_event_idx on public.draft_series (event_id) where event_id is not null;

drop trigger if exists draft_series_touch on public.draft_series;
create trigger draft_series_touch before update on public.draft_series
  for each row execute function private.touch_updated_at();

create table if not exists public.draft_series_games (
  series_id    text not null references public.draft_series (id) on delete cascade,
  game_number  int not null check (game_number between 1 and 7),
  side_a       text not null check (side_a in ('blue', 'red')),
  match_id     text check (match_id is null or match_id ~ '^[A-Z0-9]{2,5}_[0-9]{1,15}$'),
  winner       text check (winner is null or winner in ('A', 'B')),
  ended_at     timestamptz,
  primary key (series_id, game_number)
);
create unique index if not exists draft_series_games_match_uniq
  on public.draft_series_games (series_id, match_id) where match_id is not null;

-- Reads: confirmed members of the group of either team. Writes: none for the app. Only the functions below and the
-- service role (later lots) write, so a member cannot forge a series, a holder or a result.
alter table public.draft_series enable row level security;
alter table public.draft_series_games enable row level security;

drop policy if exists "draft_series_read" on public.draft_series;
create policy "draft_series_read" on public.draft_series for select to authenticated
  using (private.is_confirmed_group_member(team_a_group_id, (select auth.uid()))
      or private.is_confirmed_group_member(team_b_group_id, (select auth.uid())));

drop policy if exists "draft_series_games_read" on public.draft_series_games;
create policy "draft_series_games_read" on public.draft_series_games for select to authenticated
  using (exists (
    select 1 from public.draft_series s
     where s.id = series_id
       and (private.is_confirmed_group_member(s.team_a_group_id, (select auth.uid()))
         or private.is_confirmed_group_member(s.team_b_group_id, (select auth.uid())))));

revoke all on public.draft_series, public.draft_series_games from public, anon, authenticated;
grant select on public.draft_series, public.draft_series_games to authenticated;
grant all on public.draft_series, public.draft_series_games to service_role;

-- 3. draft_log: where a game comes from -------------------------------------------------------------------------------

alter table public.draft_log add column if not exists series_id text references public.draft_series (id) on delete set null;
alter table public.draft_log add column if not exists game_number int;
alter table public.draft_log drop constraint if exists draft_log_game_number_check;
alter table public.draft_log add constraint draft_log_game_number_check
  check (game_number is null or game_number between 1 and 7);
-- No pairing check between the two columns: deleting a series sets series_id to null and must keep the journal row.
create unique index if not exists draft_log_series_game_uniq
  on public.draft_log (group_id, series_id, game_number) where series_id is not null;

-- 4. Open a series ----------------------------------------------------------------------------------------------------
-- p_options keys: format (bo1, bo3, bo5, libre), games (libre only, 1 to 7), fearless (complet, souple, aucun),
-- timerSec (20 to 60, null for no timer, 30 when absent), penaltiesProposed (boolean, false when absent),
-- sideAGame1 (blue or red), teamBName (1 to 40 characters). Any other key is refused.

create or replace function public.create_draft_series(p_event uuid, p_options jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_event public.calendar_events;
  v_format text;
  v_games int;
  v_fearless text;
  v_timer int;
  v_pen boolean;
  v_side text;
  v_b text;
  v_a text;
  v_session uuid;
  v_today timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  v_id text;
  v_row public.draft_series;
begin
  if v_uid is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_event is null or p_options is null or jsonb_typeof(p_options) <> 'object' then
    raise exception 'INVALID_OPTIONS' using errcode = '22023';
  end if;

  select * into v_event from public.calendar_events where id = p_event;
  -- A non-member gets the same answer as for an event that does not exist: nothing to learn about other groups.
  if v_event.id is null or not private.is_confirmed_group_member(v_event.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_event.kind not in ('scrim', 'tournament') then
    raise exception 'INVALID_EVENT' using errcode = '22023';
  end if;

  if exists (select 1 from jsonb_object_keys(p_options) k
              where k not in ('format', 'games', 'fearless', 'timerSec', 'penaltiesProposed', 'sideAGame1', 'teamBName')) then
    raise exception 'INVALID_OPTIONS' using errcode = '22023';
  end if;

  v_format := p_options ->> 'format';
  if v_format is null or v_format not in ('bo1', 'bo3', 'bo5', 'libre') then raise exception 'INVALID_OPTIONS' using errcode = '22023'; end if;
  if v_format = 'libre' then
    if jsonb_typeof(p_options -> 'games') is distinct from 'number' or (p_options ->> 'games') !~ '^[1-7]$' then
      raise exception 'INVALID_OPTIONS' using errcode = '22023';
    end if;
    v_games := (p_options ->> 'games')::int;
  elsif p_options ? 'games' then
    raise exception 'INVALID_OPTIONS' using errcode = '22023';
  end if;

  v_fearless := p_options ->> 'fearless';
  if v_fearless is null or v_fearless not in ('complet', 'souple', 'aucun') then raise exception 'INVALID_OPTIONS' using errcode = '22023'; end if;

  if not (p_options ? 'timerSec') then
    v_timer := 30;
  elsif jsonb_typeof(p_options -> 'timerSec') = 'null' then
    v_timer := null;
  elsif jsonb_typeof(p_options -> 'timerSec') = 'number' and (p_options ->> 'timerSec') ~ '^[0-9]{2}$'
        and (p_options ->> 'timerSec')::int between 20 and 60 then
    v_timer := (p_options ->> 'timerSec')::int;
  else
    raise exception 'INVALID_OPTIONS' using errcode = '22023';
  end if;

  if not (p_options ? 'penaltiesProposed') then
    v_pen := false;
  elsif jsonb_typeof(p_options -> 'penaltiesProposed') = 'boolean' then
    v_pen := (p_options ->> 'penaltiesProposed')::boolean;
  else
    raise exception 'INVALID_OPTIONS' using errcode = '22023';
  end if;

  v_side := p_options ->> 'sideAGame1';
  if v_side is null or v_side not in ('blue', 'red') then raise exception 'INVALID_OPTIONS' using errcode = '22023'; end if;

  v_b := p_options ->> 'teamBName';
  if jsonb_typeof(p_options -> 'teamBName') is distinct from 'string' or v_b !~ '^[^<>&"[:cntrl:]]{1,40}$' then
    raise exception 'INVALID_OPTIONS' using errcode = '22023';
  end if;

  -- The daily cap per group, counted under a lock so two requests at once cannot both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('draft_series:' || v_event.group_id::text, 0));
  if (select count(*) from public.draft_series
       where team_a_group_id = v_event.group_id and created_at >= v_today) >= 20 then
    raise exception 'DAILY_LIMIT' using errcode = '54000';
  end if;

  v_a := left(trim((select name from public.groups where id = v_event.group_id)), 40);
  v_session := (select id from public.team_sessions where calendar_event_id = v_event.id);
  v_id := translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_');

  insert into public.draft_series (id, team_a_group_id, event_id, session_id, holder_a_user_id, created_by, format, games,
                                   fearless, timer_sec, penalties_proposed, side_a_game1, team_a_name, team_b_name)
  values (v_id, v_event.group_id, v_event.id, v_session, v_uid, v_uid, v_format, v_games,
          v_fearless, v_timer, v_pen, v_side, v_a, v_b)
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id, 'groupId', v_row.team_a_group_id, 'eventId', v_row.event_id, 'sessionId', v_row.session_id,
    'holderUid', v_row.holder_a_user_id, 'format', v_row.format, 'games', v_row.games, 'fearless', v_row.fearless,
    'timerSec', v_row.timer_sec, 'penaltiesProposed', v_row.penalties_proposed, 'sideAGame1', v_row.side_a_game1,
    'teamAName', v_row.team_a_name, 'teamBName', v_row.team_b_name);
end;
$$;
revoke all on function public.create_draft_series(uuid, jsonb) from public, anon;
grant execute on function public.create_draft_series(uuid, jsonb) to authenticated;

-- 5. Is the caller a confirmed member of the group of this team? --------------------------------------------------------
-- Always a boolean: an unknown series, an unknown team and a team without a group all answer false.

create or replace function public.draft_member_check(p_series text, p_team text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select private.is_confirmed_group_member(
             case p_team when 'A' then s.team_a_group_id when 'B' then s.team_b_group_id end,
             (select auth.uid()))
      from public.draft_series s
     where s.id = p_series), false)
$$;
revoke all on function public.draft_member_check(text, text) from public, anon;
grant execute on function public.draft_member_check(text, text) to authenticated;

-- 6. The worker records the current holder (spec 5.4) -------------------------------------------------------------------
-- Service role only: the browser cannot call it. The new holder must be a confirmed member of group A, and the series
-- must still be open.

create or replace function public.set_draft_holder(p_series text, p_holder uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_series public.draft_series;
begin
  select * into v_series from public.draft_series where id = p_series for update;
  if v_series.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_series.status <> 'open' then raise exception 'SERIES_ENDED' using errcode = '55000'; end if;
  if not private.is_confirmed_group_member(v_series.team_a_group_id, p_holder) then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  update public.draft_series set holder_a_user_id = p_holder where id = p_series;
end;
$$;
revoke all on function public.set_draft_holder(text, uuid) from public, anon, authenticated;
grant execute on function public.set_draft_holder(text, uuid) to service_role;
