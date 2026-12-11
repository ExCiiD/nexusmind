-- 18/12/2026 (Drafter Ascend, decision of 11/12 « Lien Drafter créé avec l'événement », SPEC_DRAFTER_11-12.md 5.10).
-- WRITTEN, NOT APPLIED. Cyber review, then the user's go. Rollback: supabase/rollback/20261218000000_rollback.sql.
-- Tests: scripts/test-draft-autolink.mjs. Needs 20261212110000 (series) and 20261212110100 (purge, applied OFF).
-- Additive: three nullable or defaulted columns on draft_series, one new table, new functions and triggers. Two
-- existing functions are redefined with one change each (create_draft_series, run_draft_series_purge). Re-runnable.
--
-- What it adds
--   1. draft_series.auto (created with its event), scheduled_at (the event's start) and opened_at (the room's real
--      opening). One auto series per event at most.
--   2. public.draft_series_links: the two link tokens of an auto series, created with it, so the link can be shared
--      before the room exists. Readable by the holder, the staff and the calendar editors of group A, all confirmed
--      members (user decision of 11/12 on Cyber AL-3). A player sees only their own link, the room address without a
--      token, opened with their account. Plain text, by design: the link must be copyable from the event at any time.
--      Not in the Realtime publication.
--   3. Triggers on calendar_events. Insert of a scrim or tournament creates the auto series. A new start time moves
--      scheduled_at. Another kind, or a delete, erases a series whose room is not open yet (the link answers unknown).
--      They never make the event fail: over a cap, or on any error, the event is saved without a link.
--   4. A trigger on scrims: the opponent's name and the Bo follow the slot while the room is not open.
--   5. public.ensure_event_draft_series(event): « Créer le lien » for an older event, or after a cap skipped it.
--   6. public.draft_series_gate(series, token): what the room page shows before the room exists (waiting, countdown).
--      Callable without an account with a link token, or by a confirmed member of group A.
--   7. public.claim_draft_series(series): a confirmed member of group A opens the room. From the scheduled time anyone
--      of them, before it the holder and the staff only. The one who opens becomes holder (decision 10).
--   8. public.draft_series_room_links(series): the worker reads the two tokens with the holder's JWT and creates the
--      room with them instead of drawing new ones. Marks the series opened.
--   9. create_draft_series: its daily cap of 20 no longer counts auto series.
--  10. run_draft_series_purge: 7 days after the later of the scheduled time and the real opening (creation for a
--      manual series, as before), so a scrim planned in 10 days is not purged before.
-- Caps of the auto series: 20 per group and per scheduled day (UTC), 200 not yet opened per group.

begin;

-- 1. Columns ----------------------------------------------------------------------------------------------------------

alter table public.draft_series add column if not exists auto boolean not null default false;
alter table public.draft_series add column if not exists scheduled_at timestamptz;
alter table public.draft_series add column if not exists opened_at timestamptz;
alter table public.draft_series drop constraint if exists draft_series_auto_check;
alter table public.draft_series add constraint draft_series_auto_check check (not auto or scheduled_at is not null);
create unique index if not exists draft_series_auto_event_uniq on public.draft_series (event_id) where auto and event_id is not null;
create index if not exists draft_series_auto_day_idx on public.draft_series (team_a_group_id, scheduled_at) where auto;

-- 2. The link tokens --------------------------------------------------------------------------------------------------

create table if not exists public.draft_series_links (
  series_id       text primary key references public.draft_series (id) on delete cascade,
  adverse_token   text not null check (adverse_token ~ '^[A-Za-z0-9_-]{32}$'),
  spectator_token text not null check (spectator_token ~ '^[A-Za-z0-9_-]{32}$'),
  created_at      timestamptz not null default now(),
  check (adverse_token <> spectator_token)
);
alter table public.draft_series_links enable row level security;
drop policy if exists "draft_series_links_read" on public.draft_series_links;
create policy "draft_series_links_read" on public.draft_series_links for select to authenticated
  using (exists (select 1 from public.draft_series s
                  where s.id = series_id
                    and private.is_confirmed_group_member(s.team_a_group_id, (select auth.uid()))
                    and (s.holder_a_user_id = (select auth.uid())
                         or private.is_group_staff(s.team_a_group_id, (select auth.uid()))
                         or private.can_edit_calendar(s.team_a_group_id, (select auth.uid())))));
revoke all on public.draft_series_links from public, anon, authenticated;
grant select on public.draft_series_links to authenticated;
grant all on public.draft_series_links to service_role;

-- 3. Helpers ----------------------------------------------------------------------------------------------------------

-- 32 URL-safe characters (24 random bytes), the shape of the worker's own tokens.
create or replace function private.draft_link_token()
returns text language sql volatile set search_path = ''
as $$ select translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_') $$;
revoke all on function private.draft_link_token() from public, anon, authenticated;

-- The opponent's name as the launch panel cleans it (draftLaunchCore.defaultLaunchOptions), « Adversaire » when empty.
create or replace function private.draft_team_b_name(p_name text)
returns text language sql immutable set search_path = ''
as $$
  select coalesce(nullif(btrim(left(btrim(regexp_replace(coalesce(p_name, ''), '[<>&"[:cntrl:]]', '', 'g')), 40)), ''), 'Adversaire')
$$;
revoke all on function private.draft_team_b_name(text) from public, anon, authenticated;

-- Creates the auto series of a scrim or tournament event, with its tokens. Returns its id, the existing one if there
-- is one, or null when the event is not a match or a cap is reached (p_strict raises DAILY_LIMIT instead).
create or replace function private.draft_autolink(p_event uuid, p_strict boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event public.calendar_events;
  v_scrim public.scrims;
  v_day timestamptz;
  v_id text;
  v_holder uuid;
begin
  select * into v_event from public.calendar_events where id = p_event;
  if v_event.id is null or v_event.kind not in ('scrim', 'tournament') then return null; end if;
  select id into v_id from public.draft_series where event_id = p_event and auto;
  if v_id is not null then return v_id; end if;

  perform pg_advisory_xact_lock(hashtextextended('draft_series_auto:' || v_event.group_id::text, 0));
  v_day := date_trunc('day', v_event.starts_at at time zone 'utc') at time zone 'utc';
  if (select count(*) from public.draft_series
       where team_a_group_id = v_event.group_id and auto and scheduled_at >= v_day and scheduled_at < v_day + interval '1 day') >= 20
     or (select count(*) from public.draft_series
          where team_a_group_id = v_event.group_id and auto and opened_at is null and status = 'open') >= 200 then
    if p_strict then raise exception 'DAILY_LIMIT' using errcode = '54000'; end if;
    return null;
  end if;

  -- The opponent and the Bo are known only when the scrim row exists (save_match_event writes it after the event).
  -- The scrims trigger below fills them in then.
  -- Cyber AL-1: only a scrim of the same group (calendar_event_id is not tied to the group by the schema)
  select * into v_scrim from public.scrims where calendar_event_id = p_event and group_id = v_event.group_id;
  -- Cyber AL-2: the holder is the caller (created_by is chosen by the client), else the event's author, and only a
  -- confirmed member of the group. Otherwise nobody: the first member who opens the room becomes holder.
  v_holder := coalesce((select auth.uid()), v_event.created_by);
  if not private.is_confirmed_group_member(v_event.group_id, v_holder) then v_holder := null; end if;
  v_id := translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_');
  insert into public.draft_series (id, team_a_group_id, event_id, session_id, holder_a_user_id, created_by, format, games,
                                   fearless, timer_sec, penalties_proposed, side_a_game1, team_a_name, team_b_name,
                                   auto, scheduled_at)
  values (v_id, v_event.group_id, v_event.id, (select id from public.team_sessions where calendar_event_id = v_event.id),
          v_holder, v_holder, coalesce(v_scrim.bo_format, 'bo1'), null,
          'complet', 30, true, 'blue',
          coalesce(nullif(btrim(left(btrim((select name from public.groups where id = v_event.group_id)), 40)), ''), 'Ascend'),
          private.draft_team_b_name(v_scrim.opponent),
          true, v_event.starts_at);
  insert into public.draft_series_links (series_id, adverse_token, spectator_token)
  values (v_id, private.draft_link_token(), private.draft_link_token());
  return v_id;
end;
$$;
revoke all on function private.draft_autolink(uuid, boolean) from public, anon, authenticated;

-- 4. Triggers on the event --------------------------------------------------------------------------------------------

create or replace function private.draft_autolink_on_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  begin
    perform private.draft_autolink(new.id, false);
  exception when others then
    -- never lose the event for its link: it is created without one, « Créer le lien » stays possible
    raise warning 'draft autolink skipped for event %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.draft_autolink_on_insert() from public, anon, authenticated;

create or replace function private.draft_autolink_on_update()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  begin
    if new.kind in ('scrim', 'tournament') then
      if old.kind not in ('scrim', 'tournament') then
        perform private.draft_autolink(new.id, false);
      elsif new.starts_at is distinct from old.starts_at then
        update public.draft_series set scheduled_at = new.starts_at
         where event_id = new.id and auto and opened_at is null;
      end if;
    else
      delete from public.draft_series where event_id = new.id and auto and opened_at is null;
    end if;
  exception when others then
    -- never lose the change of the event for its link
    raise warning 'draft autolink skipped for event %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.draft_autolink_on_update() from public, anon, authenticated;

-- Before the delete: the foreign key would only null event_id. A room already open keeps living.
create or replace function private.draft_autolink_on_delete()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  begin
    delete from public.draft_series where event_id = old.id and auto and opened_at is null;
  exception when others then
    raise warning 'draft autolink cleanup skipped for event %: %', old.id, sqlerrm;
  end;
  return old;
end;
$$;
revoke all on function private.draft_autolink_on_delete() from public, anon, authenticated;

-- Named after calendar_event_auto_team_session so it runs after it (row triggers run by name) and finds the session.
drop trigger if exists draft_series_autolink on public.calendar_events;
create trigger draft_series_autolink after insert on public.calendar_events
  for each row execute function private.draft_autolink_on_insert();
drop trigger if exists draft_series_autolink_update on public.calendar_events;
create trigger draft_series_autolink_update after update of starts_at, kind on public.calendar_events
  for each row execute function private.draft_autolink_on_update();
drop trigger if exists draft_series_autolink_delete on public.calendar_events;
create trigger draft_series_autolink_delete before delete on public.calendar_events
  for each row execute function private.draft_autolink_on_delete();

-- 5. The opponent and the Bo follow the slot --------------------------------------------------------------------------

create or replace function private.draft_autolink_from_scrim()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.calendar_event_id is null then return null; end if;
  update public.draft_series
     set team_b_name = private.draft_team_b_name(new.opponent),
         format = coalesce(new.bo_format, 'bo1')
   where event_id = new.calendar_event_id and auto and opened_at is null
     and team_a_group_id = new.group_id -- Cyber AL-1: a scrim of another group never touches this series
     and (team_b_name is distinct from private.draft_team_b_name(new.opponent) or format is distinct from coalesce(new.bo_format, 'bo1'));
  return null;
end;
$$;
revoke all on function private.draft_autolink_from_scrim() from public, anon, authenticated;

drop trigger if exists draft_series_autolink_scrim on public.scrims;
create trigger draft_series_autolink_scrim after insert or update of opponent, bo_format, calendar_event_id on public.scrims
  for each row execute function private.draft_autolink_from_scrim();

-- 6. « Créer le lien » ------------------------------------------------------------------------------------------------
-- Any confirmed member of the event's group (the same people who may launch a draft). Returns the series id.

create or replace function public.ensure_event_draft_series(p_event uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_event public.calendar_events;
  v_id text;
begin
  select * into v_event from public.calendar_events where id = p_event;
  if v_uid is null or v_event.id is null or not private.is_confirmed_group_member(v_event.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_event.kind not in ('scrim', 'tournament') then raise exception 'INVALID_EVENT' using errcode = '22023'; end if;
  v_id := private.draft_autolink(p_event, true);
  -- the scrim row exists by now: take its opponent and Bo
  update public.draft_series s
     set team_b_name = private.draft_team_b_name(c.opponent), format = coalesce(c.bo_format, 'bo1')
    from public.scrims c
   where s.id = v_id and c.calendar_event_id = p_event and c.group_id = v_event.group_id and s.opened_at is null;
  return v_id;
end;
$$;
revoke all on function public.ensure_event_draft_series(uuid) from public, anon;
grant execute on function public.ensure_event_draft_series(uuid) to authenticated;

-- 7. What the room page shows before the room exists ------------------------------------------------------------------
-- state: unknown (no such series, or erased with its event), manual (launched by hand: the usual room), forbidden
-- (neither a token of this series nor a confirmed member of group A), waiting (not opened yet), open.
-- Nothing about the series is returned unless the caller proves a link token or is a member of group A.

create or replace function public.draft_series_gate(p_series text, p_token text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.draft_series;
  v_l public.draft_series_links;
  v_member boolean;
  v_editor boolean;
begin
  if p_series is null or p_series !~ '^[A-Za-z0-9_-]{8,32}$' then return jsonb_build_object('state', 'unknown'); end if;
  select * into v_s from public.draft_series where id = p_series;
  if v_s.id is null then return jsonb_build_object('state', 'unknown'); end if;
  if not v_s.auto then return jsonb_build_object('state', 'manual'); end if;
  select * into v_l from public.draft_series_links where series_id = p_series;
  v_member := v_uid is not null and private.is_confirmed_group_member(v_s.team_a_group_id, v_uid);
  if not v_member and not (p_token is not null and v_l.series_id is not null
                           and (p_token = v_l.adverse_token or p_token = v_l.spectator_token)) then
    return jsonb_build_object('state', 'forbidden');
  end if;
  v_editor := v_member and (private.is_group_staff(v_s.team_a_group_id, v_uid) or private.can_edit_calendar(v_s.team_a_group_id, v_uid));
  return jsonb_build_object(
    'state', case when v_s.opened_at is null and v_s.status = 'open' then 'waiting' else 'open' end,
    'scheduledAt', v_s.scheduled_at,
    'serverTime', now(),
    'kind', (select kind from public.calendar_events where id = v_s.event_id),
    'teamAName', v_s.team_a_name,
    'teamBName', v_s.team_b_name,
    'member', v_member,
    'holder', v_member and v_s.holder_a_user_id = v_uid,
    'canOpen', v_member and v_s.status = 'open' and v_s.opened_at is null
               and (now() >= v_s.scheduled_at or v_s.holder_a_user_id = v_uid or v_editor));
end;
$$;
revoke all on function public.draft_series_gate(text, text) from public;
grant execute on function public.draft_series_gate(text, text) to anon, authenticated;

-- 8. Open the room ----------------------------------------------------------------------------------------------------

create or replace function public.claim_draft_series(p_series text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.draft_series;
begin
  if v_uid is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into v_s from public.draft_series where id = p_series for update;
  if v_s.id is null or not private.is_confirmed_group_member(v_s.team_a_group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not v_s.auto or v_s.status <> 'open' then raise exception 'INVALID_SERIES' using errcode = '22023'; end if;
  if v_s.opened_at is null then
    if now() < v_s.scheduled_at and v_s.holder_a_user_id is distinct from v_uid
       and not private.is_group_staff(v_s.team_a_group_id, v_uid) and not private.can_edit_calendar(v_s.team_a_group_id, v_uid) then
      raise exception 'TOO_EARLY' using errcode = '55000';
    end if;
    update public.draft_series
       set holder_a_user_id = v_uid, opened_at = now(),
           session_id = coalesce(session_id, (select id from public.team_sessions where calendar_event_id = v_s.event_id))
     where id = p_series
    returning * into v_s;
  end if;
  return jsonb_build_object('id', v_s.id, 'holderUid', v_s.holder_a_user_id, 'openedAt', v_s.opened_at);
end;
$$;
revoke all on function public.claim_draft_series(text) from public, anon;
grant execute on function public.claim_draft_series(text) to authenticated;

-- Called by the worker with the JWT of the person who creates the room. Null for a manual series (the worker draws
-- its own tokens). The holder only, while the series is open.
create or replace function public.draft_series_room_links(p_series text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.draft_series;
  v_l public.draft_series_links;
begin
  if v_uid is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into v_s from public.draft_series where id = p_series for update;
  if v_s.id is null or not private.is_confirmed_group_member(v_s.team_a_group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not v_s.auto then return null; end if;
  if v_s.status <> 'open' or v_s.holder_a_user_id is distinct from v_uid then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_l from public.draft_series_links where series_id = p_series;
  if v_l.series_id is null then return null; end if;
  if v_s.opened_at is null then
    update public.draft_series
       set opened_at = now(),
           session_id = coalesce(session_id, (select id from public.team_sessions where calendar_event_id = v_s.event_id))
     where id = p_series;
  end if;
  return jsonb_build_object('adverse', v_l.adverse_token, 'spectator', v_l.spectator_token);
end;
$$;
revoke all on function public.draft_series_room_links(text) from public, anon;
grant execute on function public.draft_series_room_links(text) to authenticated;

-- 9. The manual cap no longer counts the auto series ------------------------------------------------------------------
-- Same function as 20261212110000, one change: « and not auto » in the daily count.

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

  perform pg_advisory_xact_lock(hashtextextended('draft_series:' || v_event.group_id::text, 0));
  if (select count(*) from public.draft_series
       where team_a_group_id = v_event.group_id and created_at >= v_today and not auto) >= 20 then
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

-- 10. Purge: 7 days after the later of the scheduled time and the real opening ---------------------------------------
-- Same function as 20261212110100, one change: the date it counts from. Still OFF until 20261212110400.

create or replace function public.run_draft_series_purge(p_now timestamptz default null)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  if not private.draft_series_purge_enabled() then return 0; end if;
  delete from public.draft_series
   where status = 'open'
     and greatest(coalesce(scheduled_at, created_at), coalesce(opened_at, created_at)) < coalesce(p_now, now()) - interval '7 days';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function public.run_draft_series_purge(timestamptz) from public, anon, authenticated;
grant execute on function public.run_draft_series_purge(timestamptz) to service_role;

commit;
