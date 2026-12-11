-- Rollback of 20261218000000_draft_series_autolink.sql. Re-runnable.
-- The auto series whose room never opened are erased first (without their link they would be dead rows). Those whose
-- room opened stay, as plain series. create_draft_series and run_draft_series_purge go back to their earlier text.
begin;

drop trigger if exists draft_series_autolink on public.calendar_events;
drop trigger if exists draft_series_autolink_update on public.calendar_events;
drop trigger if exists draft_series_autolink_delete on public.calendar_events;
drop trigger if exists draft_series_autolink_scrim on public.scrims;

do $rb$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'draft_series' and column_name = 'auto') then
    execute 'delete from public.draft_series where auto and opened_at is null';
  end if;
end
$rb$;

drop function if exists public.draft_series_room_links(text);
drop function if exists public.claim_draft_series(text);
drop function if exists public.draft_series_gate(text, text);
drop function if exists public.ensure_event_draft_series(uuid);
drop function if exists private.draft_autolink_from_scrim();
drop function if exists private.draft_autolink_on_delete();
drop function if exists private.draft_autolink_on_update();
drop function if exists private.draft_autolink_on_insert();
drop function if exists private.draft_autolink(uuid, boolean);
drop function if exists private.draft_team_b_name(text);
drop function if exists private.draft_link_token();
drop table if exists public.draft_series_links;

drop index if exists public.draft_series_auto_day_idx;
drop index if exists public.draft_series_auto_event_uniq;
alter table public.draft_series drop constraint if exists draft_series_auto_check;
alter table public.draft_series drop column if exists opened_at;
alter table public.draft_series drop column if exists scheduled_at;
alter table public.draft_series drop column if exists auto;

-- create_draft_series as in 20261212110000 (the daily count of every series of the group)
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

-- run_draft_series_purge as in 20261212110100 (7 days after creation)
create or replace function public.run_draft_series_purge(p_now timestamptz default null)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  if not private.draft_series_purge_enabled() then return 0; end if;
  delete from public.draft_series
   where status = 'open' and created_at < coalesce(p_now, now()) - interval '7 days';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function public.run_draft_series_purge(timestamptz) from public, anon, authenticated;
grant execute on function public.run_draft_series_purge(timestamptz) to service_role;

commit;
