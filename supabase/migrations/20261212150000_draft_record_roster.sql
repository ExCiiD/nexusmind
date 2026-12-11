-- 12/12/2026 (Drafter Ascend, lot 6, Cyber follow-up). WRITTEN, NOT APPLIED. Rollback: supabase/rollback/20261212150000_rollback.sql.
-- Needs 20261212140000_draft_log_import.sql (the column draft_log.roster_count) and 20261212130200_draft_record.sql.
-- Re-creates public.record_draft_series so that the filing also fills draft_log.roster_count when it knows the match: the
-- number of verified members of group A whose puuid is among the participants of the match the session filed (null when the
-- match is not there, which the stats show as « roster inconnu »). A row the sync already completed keeps its own value.
-- Everything else in the function is exactly 20261212130200_draft_record.sql. Kept apart so that file does not depend on a
-- column of a later migration.
begin;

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
  v_roster smallint;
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

    -- How many of the roster played the game (draft_log.roster_count, lot 9): the verified members of group A whose puuid is among
    -- the participants of the match the session filed for this match id. Unknown (null) without that match or when it is not
    -- the match of the row (same coherence rule as the trigger of lot 5).
    v_roster := null;
    if v_match_in is not null and exists (
      select 1 from public.team_session_games tg
       where tg.session_id = v_series.session_id and tg.match_id = v_match_in
         and (tg.match_json -> 'metadata' ->> 'matchId') = tg.match_id
         and jsonb_typeof(tg.match_json -> 'info' -> 'participants') = 'array') then
      select least(10, count(*))::smallint into v_roster
        from public.group_members m
       where m.group_id = v_series.team_a_group_id and m.puuid_status = 'verified' and m.puuid is not null
         and m.puuid in (select p.value ->> 'puuid'
                           from public.team_session_games tg
                          cross join lateral jsonb_array_elements(tg.match_json -> 'info' -> 'participants') p(value)
                          where tg.session_id = v_series.session_id and tg.match_id = v_match_in
                            and (tg.match_json -> 'metadata' ->> 'matchId') = tg.match_id and jsonb_typeof(p.value) = 'object');
    end if;

    -- Completes the row the sync made for this match (same side), else writes a new one. The conflict clause is atomic:
    -- the journal sync can run at the same moment.
    v_id := null;
    insert into public.draft_log (group_id, match_id, source, played_at, patch, opponent_name, opponent_key, side, win,
                                  our_picks, their_picks, our_bans, their_bans, pick_order, actions, notes, created_by, series_id, game_number, roster_count)
    values (v_series.team_a_group_id, v_match, v_source, coalesce(v_ended, v_series.created_at), v_patch, v_opp,
            lower(regexp_replace(trim(v_opp), '\s+', ' ', 'g')), v_side, v_win,
            v_our_picks, v_their_picks, v_our_bans, v_their_bans, v_order, v_acts, v_notes, v_series.created_by, v_series.id, v_n, v_roster)
    on conflict (group_id, match_id) where match_id is not null do update set
      our_picks = excluded.our_picks, their_picks = excluded.their_picks, our_bans = excluded.our_bans, their_bans = excluded.their_bans,
      pick_order = excluded.pick_order, actions = excluded.actions, series_id = excluded.series_id, game_number = excluded.game_number,
      -- Cyber L10-1: a row that came from an imported file (import_ref) gives way: the result and the date of the room replace the
      -- file's, and the mark goes. Only a row of the same side, never filed, dated from the series (the where below) is taken over.
      win = case when public.draft_log.import_ref is not null then excluded.win else coalesce(public.draft_log.win, excluded.win) end,
      played_at = case when public.draft_log.import_ref is not null then excluded.played_at else public.draft_log.played_at end,
      import_ref = null,
      roster_count = coalesce(public.draft_log.roster_count, excluded.roster_count),
      notes = left(nullif(concat_ws(E'\n', public.draft_log.notes, excluded.notes), ''), 4000)
      -- Cyber L6-1: only a row that belongs to nobody yet and dates from the series (the row the sync made while it was played).
      -- A match id lifted from another row of the group would otherwise let a player rewrite a row only the staff can edit.
      where public.draft_log.side = excluded.side and public.draft_log.series_id is null
        and public.draft_log.played_at >= v_series.created_at - interval '1 hour'
    returning id, (xmax <> 0) into v_id, v_merged;

    if v_id is null then
      -- the match id belongs to another game (other side): the draft is kept, without the match id
      insert into public.draft_log (group_id, match_id, source, played_at, patch, opponent_name, opponent_key, side, win,
                                    our_picks, their_picks, our_bans, their_bans, pick_order, actions, notes, created_by, series_id, game_number, roster_count)
      values (v_series.team_a_group_id, null, v_source, coalesce(v_ended, v_series.created_at), v_patch, v_opp,
              lower(regexp_replace(trim(v_opp), '\s+', ' ', 'g')), v_side, v_win,
              v_our_picks, v_their_picks, v_our_bans, v_their_bans, v_order, v_acts,
              left(concat_ws(E'\n', v_notes, 'match_id non rapproché'), 4000), v_series.created_by, v_series.id, v_n, v_roster);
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

commit;
