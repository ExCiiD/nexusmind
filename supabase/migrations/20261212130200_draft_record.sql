-- 12/12/2026 (Drafter Ascend, lot 6: SPEC_DRAFTER_11-12.md, 5.8, 6.7 and 8 lot 6). WRITTEN, NOT APPLIED: Cyber review of
-- lots 5 and 6 together, then the user's go. Rollback: supabase/rollback/20261212130200_rollback.sql.
-- Tests: scripts/test-draft-record.mjs. Additive only: one nullable column on draft_log, two functions. Re-runnable.
--
-- What it adds
--   1. draft_log.actions (jsonb, nullable): the exact sequence of one game of the Drafter, as { actions: [20 steps],
--      events: [at most 30 undos and penalties] } (spec 6.7). Checked by private.is_draft_actions(actions, side): the 20
--      steps in the order of DRAFT_SEQUENCE (kind and side of every step), Data Dragon keys or null, the team of each step
--      coherent with the side of the row. The column is read with the rest of draft_log. Writing it needs no new grant:
--      the staff's INSERT is table-wide (lot 10 imports with it), UPDATE keeps its column list.
--   2. public.record_draft_series(series, games): the ONE write of a series into the journal of group A. Service role
--      only, called by the Edge Function draft-record, which the worker calls with a dedicated secret. The responsable of
--      a series can be a player, who has no right to write draft_log, so the write is done here and nowhere else.
--        - the series must exist and be open. A second call is refused (ALREADY_RECORDED) and nothing changes.
--        - every game is validated before anything is written: shape, keys, bounds, lanes are an exact permutation of the
--          picks of each team, the lane of every pick entry matches the lanes, the sequence is valid for the side.
--        - a game with a Riot match id that already has a row in the journal (the one syncDraftsFromGames made) COMPLETES
--          that row: final lanes as roles, bans, pick order, actions, series and game number. The result and the source of
--          the existing row stay. A row on the other side than the room says (the match id belongs to another game) is not
--          touched: the game is written as a new row without match id.
--        - any other game is a new row (source scrim or tournament from the event, else manual).
--        - all or nothing: one error and nothing is written. Then the series is marked ended.
--   3. A trigger on draft_log: series_id can only be set by record_draft_series (Cyber L6-2). Without it a staff member could
--      create a row holding the series id and game number of an open series and make its filing fail every time.
--   Corrections after the write belong to the staff, in Draft Sim > Journal, with the rights draft_log already has.

begin;

-- 1. The validator ------------------------------------------------------------------------------------------------------

create or replace function private.is_draft_actions(p jsonb, p_side text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  -- DRAFT_SEQUENCE: bans 1 to 3 (B R B R B R), picks 1 to 3 (B R R B B R), bans 4 and 5 (R B R B), picks 4 and 5 (R B B R)
  v_kinds text[] := array['ban','ban','ban','ban','ban','ban','pick','pick','pick','pick','pick','pick','ban','ban','ban','ban','pick','pick','pick','pick'];
  v_sides text[] := array['blue','red','blue','red','blue','red','blue','red','red','blue','blue','red','red','blue','red','blue','red','blue','blue','red'];
  e jsonb;
  i int;
begin
  if p_side is null or p_side not in ('blue', 'red') or jsonb_typeof(p) is distinct from 'object' then return false; end if;
  if exists (select 1 from jsonb_object_keys(p) k where k not in ('actions', 'events')) then return false; end if;
  if jsonb_typeof(p -> 'actions') is distinct from 'array' or jsonb_array_length(p -> 'actions') <> 20 then return false; end if;
  if jsonb_typeof(p -> 'events') is distinct from 'array' or jsonb_array_length(p -> 'events') > 30 then return false; end if;

  for i in 0..19 loop
    e := (p -> 'actions') -> i;
    if jsonb_typeof(e) is distinct from 'object' then return false; end if;
    if exists (select 1 from jsonb_object_keys(e) k where k not in ('step', 'kind', 'team', 'side', 'champion', 'auto', 'lane')) then return false; end if;
    if jsonb_typeof(e -> 'step') is distinct from 'number' or (e ->> 'step') <> i::text then return false; end if;
    if (e ->> 'kind') is distinct from v_kinds[i + 1] or (e ->> 'side') is distinct from v_sides[i + 1] then return false; end if;
    if (e ->> 'team') is distinct from (case when v_sides[i + 1] = p_side then 'us' else 'them' end) then return false; end if;
    if not (e ? 'champion') or not (jsonb_typeof(e -> 'champion') = 'null'
         or (jsonb_typeof(e -> 'champion') = 'string' and (e ->> 'champion') ~ '^[A-Za-z0-9]{1,32}$')) then return false; end if;
    if jsonb_typeof(e -> 'auto') is distinct from 'boolean' then return false; end if;
    if e ? 'lane' and (v_kinds[i + 1] <> 'pick' or jsonb_typeof(e -> 'lane') is distinct from 'string'
         or (e ->> 'lane') not in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT')) then return false; end if;
  end loop;

  if exists (
    select 1 from jsonb_array_elements(p -> 'events') ev(value)
    where jsonb_typeof(ev.value) is distinct from 'object'
       or exists (select 1 from jsonb_object_keys(ev.value) k where k not in ('after_step', 'type', 'team', 'champion'))
       or jsonb_typeof(ev.value -> 'after_step') is distinct from 'number'
       or (case when (ev.value ->> 'after_step') ~ '^[0-9]{1,2}$' then (ev.value ->> 'after_step')::int > 20 else true end)
       or (ev.value ->> 'type') is null or (ev.value ->> 'type') <> all (array['undo', 'penalty'])
       or (ev.value ->> 'team') is null or (ev.value ->> 'team') <> all (array['us', 'them'])
       or (ev.value ? 'champion' and not (jsonb_typeof(ev.value -> 'champion') = 'null'
            or (jsonb_typeof(ev.value -> 'champion') = 'string' and (ev.value ->> 'champion') ~ '^[A-Za-z0-9]{1,32}$')))
  ) then return false; end if;
  return true;
end
$$;
revoke all on function private.is_draft_actions(jsonb, text) from public, anon;
grant execute on function private.is_draft_actions(jsonb, text) to authenticated, service_role;

alter table public.draft_log add column if not exists actions jsonb;
alter table public.draft_log drop constraint if exists draft_log_actions_check;
alter table public.draft_log add constraint draft_log_actions_check
  check (actions is null or private.is_draft_actions(actions, side));

-- 2. The one write of a series ------------------------------------------------------------------------------------------
-- p_games: 1 to 7 objects { n, sideA, winner (A, B or null), matchId (or null), endedAt (UTC ISO text or null), patch
-- (or null), lanes { A: [champions TOP to SUPPORT], B: [...] }, actions { actions, events }, notes (text or null) }.
-- A is the team of group A (us in the journal), B the opponent.

create or replace function public.record_draft_series(p_series text, p_games jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_series public.draft_series;
  v_kind text;
  v_source text;
  v_lanes constant text[] := array['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'];
  g jsonb;
  v_n int;
  v_seen int[] := '{}';
  v_side text;
  v_winner text;
  v_match text;
  v_match_in text;
  v_ended timestamptz;
  v_patch text;
  v_acts jsonb;
  v_la jsonb;
  v_lb jsonb;
  v_our_picks jsonb;
  v_their_picks jsonb;
  v_our_bans jsonb;
  v_their_bans jsonb;
  v_order jsonb;
  v_notes text;
  v_win boolean;
  v_id uuid;
  v_merged boolean;
  v_written int := 0;
  v_completed int := 0;
  v_opp text;
begin
  if jsonb_typeof(p_games) is distinct from 'array' or jsonb_array_length(p_games) not between 1 and 7 or length(p_games::text) > 100000 then
    raise exception 'INVALID_GAMES' using errcode = '22023';
  end if;

  select * into v_series from public.draft_series where id = p_series for update;
  if v_series.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_series.status <> 'open' then raise exception 'ALREADY_RECORDED' using errcode = '55000'; end if;

  v_kind := (select kind from public.calendar_events where id = v_series.event_id);
  v_source := case v_kind when 'tournament' then 'tournament' when 'scrim' then 'scrim' else 'manual' end;
  v_opp := left(trim(v_series.team_b_name), 80);

  for g in select value from jsonb_array_elements(p_games) loop
    if jsonb_typeof(g) is distinct from 'object'
       or exists (select 1 from jsonb_object_keys(g) k where k not in ('n', 'sideA', 'winner', 'matchId', 'endedAt', 'patch', 'lanes', 'actions', 'notes')) then
      raise exception 'INVALID_GAME' using errcode = '22023';
    end if;
    if jsonb_typeof(g -> 'n') is distinct from 'number' or (g ->> 'n') !~ '^[1-7]$' then raise exception 'INVALID_GAME' using errcode = '22023'; end if;
    v_n := (g ->> 'n')::int;
    if v_n = any (v_seen) then raise exception 'INVALID_GAME' using errcode = '22023'; end if;
    v_seen := v_seen || v_n;

    v_side := g ->> 'sideA';
    if v_side is null or v_side not in ('blue', 'red') then raise exception 'INVALID_GAME' using errcode = '22023'; end if;
    v_winner := case jsonb_typeof(g -> 'winner') when 'string' then g ->> 'winner' else null end;
    if g ? 'winner' and jsonb_typeof(g -> 'winner') <> 'null' and v_winner not in ('A', 'B') then raise exception 'INVALID_GAME' using errcode = '22023'; end if;
    v_win := case v_winner when 'A' then true when 'B' then false else null end;

    -- A match id the journal cannot store is dropped, not refused: the game is still worth its row.
    v_match_in := case jsonb_typeof(g -> 'matchId') when 'string' then g ->> 'matchId' else null end;
    v_match := case when v_match_in ~ '^[A-Z0-9]{2,5}_[0-9]{1,15}$' then v_match_in else null end;
    v_ended := null;
    if jsonb_typeof(g -> 'endedAt') = 'string' and (g ->> 'endedAt') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{8,12}Z$' then
      begin
        v_ended := (g ->> 'endedAt')::timestamptz;
      exception when others then
        v_ended := null; -- an impossible date (month 13) is dropped, not fatal (Cyber L6-3)
      end;
    end if;
    if v_ended is not null and (v_ended < timestamptz '2009-01-01' or v_ended > now() + interval '1 day') then v_ended := null; end if;
    v_patch := case when jsonb_typeof(g -> 'patch') = 'string' and (g ->> 'patch') ~ '^[0-9]{1,2}\.[0-9]{1,2}$' then g ->> 'patch' else null end;
    v_notes := case when jsonb_typeof(g -> 'notes') = 'string'
                    then nullif(left(regexp_replace(g ->> 'notes', '[[:cntrl:]]', ' ', 'g'), 1000), '') else null end;

    v_acts := g -> 'actions';
    if not private.is_draft_actions(v_acts, v_side) then raise exception 'INVALID_GAME' using errcode = '22023'; end if;
    if jsonb_typeof(g -> 'lanes') is distinct from 'object' or (select count(*) from jsonb_object_keys(g -> 'lanes') k where k in ('A', 'B')) <> 2
       or (select count(*) from jsonb_object_keys(g -> 'lanes')) <> 2 then
      raise exception 'INVALID_GAME' using errcode = '22023';
    end if;
    v_la := g -> 'lanes' -> 'A';
    v_lb := g -> 'lanes' -> 'B';
    if jsonb_typeof(v_la) is distinct from 'array' or jsonb_typeof(v_lb) is distinct from 'array'
       or jsonb_array_length(v_la) > 5 or jsonb_array_length(v_lb) > 5
       or exists (select 1 from jsonb_array_elements(v_la || v_lb) c(value) where jsonb_typeof(c.value) <> 'string' or (c.value #>> '{}') !~ '^[A-Za-z0-9]{1,32}$') then
      raise exception 'INVALID_GAME' using errcode = '22023';
    end if;

    -- The lanes of each team are an exact permutation of the picks that team made in the sequence.
    if coalesce((select array_agg(c.v order by c.v) from jsonb_array_elements_text(v_la) c(v)), '{}'::text[])
         is distinct from coalesce((select array_agg(e.value ->> 'champion' order by e.value ->> 'champion') from jsonb_array_elements(v_acts -> 'actions') e(value)
                                     where e.value ->> 'kind' = 'pick' and e.value ->> 'team' = 'us' and jsonb_typeof(e.value -> 'champion') = 'string'), '{}'::text[])
       or coalesce((select array_agg(c.v order by c.v) from jsonb_array_elements_text(v_lb) c(v)), '{}'::text[])
         is distinct from coalesce((select array_agg(e.value ->> 'champion' order by e.value ->> 'champion') from jsonb_array_elements(v_acts -> 'actions') e(value)
                                     where e.value ->> 'kind' = 'pick' and e.value ->> 'team' = 'them' and jsonb_typeof(e.value -> 'champion') = 'string'), '{}'::text[]) then
      raise exception 'INVALID_GAME' using errcode = '22023';
    end if;
    -- A lane written on a pick entry is the lane of that champion in the final placement.
    if exists (
      select 1 from jsonb_array_elements(v_acts -> 'actions') e(value)
      where e.value ? 'lane'
        and (e.value ->> 'champion') is distinct from ((case e.value ->> 'team' when 'us' then v_la else v_lb end) ->> (array_position(v_lanes, e.value ->> 'lane') - 1))
    ) then
      raise exception 'INVALID_GAME' using errcode = '22023';
    end if;

    v_our_picks := coalesce((select jsonb_agg(jsonb_build_object('champion', c.v, 'role', v_lanes[c.i]) order by c.i) from jsonb_array_elements_text(v_la) with ordinality c(v, i)), '[]'::jsonb);
    v_their_picks := coalesce((select jsonb_agg(jsonb_build_object('champion', c.v, 'role', v_lanes[c.i]) order by c.i) from jsonb_array_elements_text(v_lb) with ordinality c(v, i)), '[]'::jsonb);
    v_our_bans := coalesce((select jsonb_agg(e.value -> 'champion' order by (e.value ->> 'step')::int) from jsonb_array_elements(v_acts -> 'actions') e(value)
                             where e.value ->> 'kind' = 'ban' and e.value ->> 'team' = 'us' and jsonb_typeof(e.value -> 'champion') = 'string'), '[]'::jsonb);
    v_their_bans := coalesce((select jsonb_agg(e.value -> 'champion' order by (e.value ->> 'step')::int) from jsonb_array_elements(v_acts -> 'actions') e(value)
                               where e.value ->> 'kind' = 'ban' and e.value ->> 'team' = 'them' and jsonb_typeof(e.value -> 'champion') = 'string'), '[]'::jsonb);
    v_order := coalesce((select jsonb_agg(e.value -> 'champion' order by (e.value ->> 'step')::int) from jsonb_array_elements(v_acts -> 'actions') e(value)
                          where e.value ->> 'kind' = 'pick' and jsonb_typeof(e.value -> 'champion') = 'string'), '[]'::jsonb);

    -- Completes the row the sync made for this match (same side), else writes a new one. The conflict clause is atomic:
    -- the journal sync can run at the same moment.
    v_id := null;
    insert into public.draft_log (group_id, match_id, source, played_at, patch, opponent_name, opponent_key, side, win,
                                  our_picks, their_picks, our_bans, their_bans, pick_order, actions, notes, created_by, series_id, game_number)
    values (v_series.team_a_group_id, v_match, v_source, coalesce(v_ended, v_series.created_at), v_patch, v_opp,
            lower(regexp_replace(trim(v_opp), '\s+', ' ', 'g')), v_side, v_win,
            v_our_picks, v_their_picks, v_our_bans, v_their_bans, v_order, v_acts, v_notes, v_series.created_by, v_series.id, v_n)
    on conflict (group_id, match_id) where match_id is not null do update set
      our_picks = excluded.our_picks, their_picks = excluded.their_picks, our_bans = excluded.our_bans, their_bans = excluded.their_bans,
      pick_order = excluded.pick_order, actions = excluded.actions, series_id = excluded.series_id, game_number = excluded.game_number,
      win = coalesce(public.draft_log.win, excluded.win),
      notes = left(nullif(concat_ws(E'\n', public.draft_log.notes, excluded.notes), ''), 4000)
      -- Cyber L6-1: only a row that belongs to nobody yet and dates from the series (the row the sync made while it was played).
      -- A match id lifted from another row of the group would otherwise let a player rewrite a row only the staff can edit.
      where public.draft_log.side = excluded.side and public.draft_log.series_id is null
        and public.draft_log.played_at >= v_series.created_at - interval '1 hour'
    returning id, (xmax <> 0) into v_id, v_merged;

    if v_id is null then
      -- the match id belongs to another game (other side): the draft is kept, without the match id
      insert into public.draft_log (group_id, match_id, source, played_at, patch, opponent_name, opponent_key, side, win,
                                    our_picks, their_picks, our_bans, their_bans, pick_order, actions, notes, created_by, series_id, game_number)
      values (v_series.team_a_group_id, null, v_source, coalesce(v_ended, v_series.created_at), v_patch, v_opp,
              lower(regexp_replace(trim(v_opp), '\s+', ' ', 'g')), v_side, v_win,
              v_our_picks, v_their_picks, v_our_bans, v_their_bans, v_order, v_acts,
              left(concat_ws(E'\n', v_notes, 'match_id non rapproché'), 4000), v_series.created_by, v_series.id, v_n);
      v_merged := false;
    end if;
    if v_merged then v_completed := v_completed + 1; else v_written := v_written + 1; end if;

    insert into public.draft_series_games (series_id, game_number, side_a, match_id, winner, ended_at)
    values (v_series.id, v_n, v_side, v_match, v_winner, v_ended)
    on conflict (series_id, game_number) do update set side_a = excluded.side_a, match_id = excluded.match_id, winner = excluded.winner, ended_at = excluded.ended_at;
  end loop;

  update public.draft_series set status = 'ended', ended_at = now() where id = v_series.id;
  return jsonb_build_object('written', v_written, 'completed', v_completed);
end;
$$;
revoke all on function public.record_draft_series(text, jsonb) from public, anon, authenticated;
grant execute on function public.record_draft_series(text, jsonb) to service_role;

-- 3. series_id is the filing's alone -----------------------------------------------------------------------------------
-- The functions here run as their owner, the app as authenticated: the trigger refuses a link made by the app. Deleting a
-- series sets series_id to null (the foreign key), which is not a link.

create or replace function private.draft_log_series_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.series_id is not null and (tg_op = 'INSERT' or new.series_id is distinct from old.series_id)
     and current_user in ('authenticated', 'anon') then
    raise exception 'SERIES_LINK_FORBIDDEN' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function private.draft_log_series_guard() from public, anon;
grant execute on function private.draft_log_series_guard() to authenticated, service_role;

drop trigger if exists draft_log_series_guard on public.draft_log;
create trigger draft_log_series_guard before insert or update of series_id on public.draft_log
  for each row execute function private.draft_log_series_guard();

commit;
