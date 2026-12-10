-- Tournois v2 (05/12/2026, DECISIONS « Tournois v2 », demande docs/notes/DEMANDE_TOURNOIS_V2_05-12.md).
-- WRITTEN, NOT APPLIED: Cyber review, PGlite test (scripts/test-tournaments-v2.mjs), then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261206000000_rollback.sql.
-- ORDER: after 20261204170000_tournaments (public.tournaments, public.save_tournament).
--
-- 1. A tournament can be saved with its name, dates and kind only (« à compléter plus tard »): format, bracket_size,
--    and for a regular tournament games_per_week and the reminder become optional. The reminder's day and hour still
--    go together.
-- 2. team_count: the real number of teams of the bracket (2 … 128, odd allowed; with pools, the teams qualified for the
--    bracket; in a league, the league's teams). bracket_size is derived from it by the server (the power of 2 at or
--    above it; the byes are bracket_size − team_count) and may now be 2.
-- 3. bo_by_phase: one format per phase, e.g. {"pool": "bo1", "bracket": "bo3", "final": "bo5"}. Keys among pool,
--    bracket, semi, final, grand_final, third_place; values bo1 / bo3 / bo5 (checked). default_bo stays (old rows, old
--    clients, the server's default for a match sent without a format): it follows bo_by_phase.bracket when sent.
-- 4. import_source: the seam of the external-bracket import (Toornament …), waiting for the user's answers. Stored
--    only, never fetched by the server: {"provider": "toornament" | "leamateur" | "other", "url": "https://…",
--    "external_id": "…"} (docs/notes/IMPORT_BRACKET_05-12.md).
-- Old rows keep their values; an old client (no team_count / bo_by_phase / import_source in its payload) keeps them
-- unchanged on update.

-- ── 1. Columns and checks ─────────────────────────────────────────────────────────────────────────────────────────
alter table public.tournaments add column if not exists team_count smallint;
alter table public.tournaments add column if not exists bo_by_phase jsonb;
alter table public.tournaments add column if not exists import_source jsonb;
alter table public.tournaments alter column format drop not null;

-- The Lot 26 checks on format, bracket_size and the regular tournament's reminder (named by Postgres): dropped, then
-- written again below, relaxed and named.
do $drop$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.tournaments'::regclass and contype = 'c'
      and (pg_get_constraintdef(oid) ~ '\mformat\M' or pg_get_constraintdef(oid) ~ '\mbracket_size\M'
        or pg_get_constraintdef(oid) ~ 'games_per_week IS NOT NULL')
  loop
    execute format('alter table public.tournaments drop constraint %I', c.conname);
  end loop;
end
$drop$;

alter table public.tournaments drop constraint if exists tournaments_v2_format;
alter table public.tournaments add constraint tournaments_v2_format
  check (format is null or format in ('single_elim', 'double_elim', 'pools_single', 'pools_double', 'league'));
alter table public.tournaments drop constraint if exists tournaments_v2_bracket_size;
alter table public.tournaments add constraint tournaments_v2_bracket_size
  check (bracket_size is null or bracket_size in (2, 4, 8, 16, 32, 64, 128));
alter table public.tournaments drop constraint if exists tournaments_v2_team_count;
alter table public.tournaments add constraint tournaments_v2_team_count
  check (team_count is null or team_count between 2 and 128);
alter table public.tournaments drop constraint if exists tournaments_v2_bracket_fits;
alter table public.tournaments add constraint tournaments_v2_bracket_fits
  check (team_count is null or bracket_size is null or bracket_size >= team_count);
alter table public.tournaments drop constraint if exists tournaments_v2_reminder_pair;
alter table public.tournaments add constraint tournaments_v2_reminder_pair
  check ((reminder_weekday is null) = (reminder_hour is null));
alter table public.tournaments drop constraint if exists tournaments_v2_bo_by_phase;
alter table public.tournaments add constraint tournaments_v2_bo_by_phase
  check (bo_by_phase is null or (
    jsonb_typeof(bo_by_phase) = 'object'
    and (bo_by_phase - array['pool', 'bracket', 'semi', 'final', 'grand_final', 'third_place']) = '{}'::jsonb
    and not jsonb_path_exists(bo_by_phase, '$.* ? (@.type() != "string" || (@ != "bo1" && @ != "bo3" && @ != "bo5"))')
  ));
alter table public.tournaments drop constraint if exists tournaments_v2_import_source;
alter table public.tournaments add constraint tournaments_v2_import_source
  check (import_source is null or (
    jsonb_typeof(import_source) = 'object'
    and (import_source - array['provider', 'url', 'external_id']) = '{}'::jsonb
    and import_source ->> 'provider' in ('toornament', 'leamateur', 'other')
    and (import_source -> 'url' is null or (jsonb_typeof(import_source -> 'url') = 'string'
      and char_length(import_source ->> 'url') <= 300 and import_source ->> 'url' ~ '^https://[^\s]+$'))
    and (import_source -> 'external_id' is null or (jsonb_typeof(import_source -> 'external_id') = 'string'
      and import_source ->> 'external_id' ~ '^[A-Za-z0-9_-]{1,100}$'))
  ));

-- ── 2. save_tournament ────────────────────────────────────────────────────────────────────────────────────────────
-- p: { series_id?, name, color?, logo_path?, kind, format?, bracket_size?, team_count?, bo_by_phase?, import_source?,
-- grand_final_reset?, third_place_match?, starts_on, ends_on, games_per_week?, default_bo?, reminder_weekday?,
-- reminder_hour?, status? }. Required: a name (or a series), kind, starts_on, ends_on. With team_count and a bracket
-- format, bracket_size is the power of 2 at or above team_count (what the client sends is ignored); a league has none.
-- On update, a key left out of team_count / bo_by_phase / import_source keeps the stored value (old clients).
create or replace function public.save_tournament(p_group uuid, p_tournament uuid, p jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_series public.tournament_series;
  v_status text := coalesce(p ->> 'status', 'planned');
  v_format text;
  v_teams smallint;
  v_size smallint;
  v_bo jsonb;
  v_import jsonb;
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
    v_format := nullif(p ->> 'format', '');
    v_teams := (p ->> 'team_count')::smallint;
    v_bo := nullif(p -> 'bo_by_phase', 'null'::jsonb);
    v_import := nullif(p -> 'import_source', 'null'::jsonb);
    if v_format is null or v_format = 'league' then
      v_size := null;
    elsif v_teams is not null then
      if v_teams < 2 or v_teams > 128 then raise exception 'INVALID' using errcode = '22023'; end if;
      v_size := 2;
      while v_size < v_teams loop v_size := v_size * 2; end loop;
    else
      v_size := (p ->> 'bracket_size')::smallint;
    end if;
    if p_tournament is null then
      -- Cyber T3: a cap per group / tournament.
      if (select count(*) from public.tournaments where group_id = p_group) >= 300 then raise exception 'LIMIT' using errcode = 'P0001'; end if;
      insert into public.tournaments (group_id, series_id, name, color, logo_path, kind, format, bracket_size, team_count, bo_by_phase,
        import_source, grand_final_reset, third_place_match, starts_on, ends_on, games_per_week, default_bo, reminder_weekday,
        reminder_hour, status, created_by)
      values (p_group, v_series.id, btrim(coalesce(p ->> 'name', v_series.name)), coalesce(p ->> 'color', v_series.color, '#c8aa6e'),
        coalesce(p ->> 'logo_path', v_series.logo_path), p ->> 'kind', v_format, v_size, v_teams, v_bo, v_import,
        coalesce((p ->> 'grand_final_reset')::boolean, false), coalesce((p ->> 'third_place_match')::boolean, false),
        (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, (p ->> 'games_per_week')::smallint,
        coalesce(p ->> 'default_bo', v_bo ->> 'bracket', 'bo3'),
        (p ->> 'reminder_weekday')::smallint, (p ->> 'reminder_hour')::smallint, v_status, (select auth.uid()))
      returning id into v_id;
    else
      update public.tournaments set
        series_id = v_series.id, name = btrim(coalesce(p ->> 'name', v_series.name)), color = coalesce(p ->> 'color', v_series.color, color),
        logo_path = coalesce(p ->> 'logo_path', v_series.logo_path), kind = p ->> 'kind', format = v_format,
        team_count = case when p ? 'team_count' then v_teams else team_count end,
        bracket_size = case
          when v_format is null or v_format = 'league' then null
          when p ? 'team_count' then v_size
          when team_count is not null then (select s from (values (2), (4), (8), (16), (32), (64), (128)) as x (s) where s >= team_count order by s limit 1)::smallint
          else v_size end,
        bo_by_phase = case when p ? 'bo_by_phase' then v_bo else bo_by_phase end,
        import_source = case when p ? 'import_source' then v_import else import_source end,
        grand_final_reset = coalesce((p ->> 'grand_final_reset')::boolean, false),
        third_place_match = coalesce((p ->> 'third_place_match')::boolean, false), starts_on = (p ->> 'starts_on')::date,
        ends_on = (p ->> 'ends_on')::date, games_per_week = (p ->> 'games_per_week')::smallint,
        default_bo = coalesce(p ->> 'default_bo', case when p ? 'bo_by_phase' then v_bo ->> 'bracket' end, default_bo),
        reminder_weekday = (p ->> 'reminder_weekday')::smallint, reminder_hour = (p ->> 'reminder_hour')::smallint,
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
      or datetime_field_overflow or numeric_value_out_of_range or invalid_parameter_value then
      raise exception 'INVALID' using errcode = '22023';
  end;
  return v_id;
end;
$$;
revoke all on function public.save_tournament(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_tournament(uuid, uuid, jsonb) to authenticated;
