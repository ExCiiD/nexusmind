-- Rollback of 20261206000000_tournaments_v2.sql (Tournois v2). Re-runnable.
-- Lost: the number of teams, the format per phase and the import source of each tournament. A draft (no format) gets
-- the Lot 26 defaults back (single elimination, 8 teams); a regular tournament without games a week or reminder gets
-- 1 game a week and Monday 10:00; a 2-team bracket becomes a 4-team one. Matches, teams and results stay.
begin;

update public.tournaments set format = 'single_elim', bracket_size = coalesce(bracket_size, 8) where format is null;
update public.tournaments set bracket_size = 8 where format <> 'league' and bracket_size is null;
update public.tournaments set bracket_size = 4 where bracket_size = 2;
update public.tournaments set games_per_week = coalesce(games_per_week, 1), reminder_weekday = coalesce(reminder_weekday, 1),
  reminder_hour = coalesce(reminder_hour, 10)
where kind = 'regular' and (games_per_week is null or reminder_weekday is null or reminder_hour is null);

alter table public.tournaments drop constraint if exists tournaments_v2_format;
alter table public.tournaments drop constraint if exists tournaments_v2_bracket_size;
alter table public.tournaments drop constraint if exists tournaments_v2_team_count;
alter table public.tournaments drop constraint if exists tournaments_v2_bracket_fits;
alter table public.tournaments drop constraint if exists tournaments_v2_reminder_pair;
alter table public.tournaments drop constraint if exists tournaments_v2_bo_by_phase;
alter table public.tournaments drop constraint if exists tournaments_v2_import_source;
alter table public.tournaments drop column if exists team_count;
alter table public.tournaments drop column if exists bo_by_phase;
alter table public.tournaments drop column if exists import_source;
alter table public.tournaments alter column format set not null;

-- The Lot 26 checks, named.
alter table public.tournaments drop constraint if exists tournaments_format_check;
alter table public.tournaments add constraint tournaments_format_check
  check (format in ('single_elim', 'double_elim', 'pools_single', 'pools_double', 'league'));
alter table public.tournaments drop constraint if exists tournaments_bracket_size_check;
alter table public.tournaments add constraint tournaments_bracket_size_check
  check (bracket_size is null or bracket_size in (4, 8, 16, 32, 64, 128));
alter table public.tournaments drop constraint if exists tournaments_bracket_needed;
alter table public.tournaments add constraint tournaments_bracket_needed check (format = 'league' or bracket_size is not null);
alter table public.tournaments drop constraint if exists tournaments_regular_reminder;
alter table public.tournaments add constraint tournaments_regular_reminder
  check (kind <> 'regular' or (games_per_week is not null and reminder_weekday is not null and reminder_hour is not null));

-- save_tournament as Lot 26 wrote it.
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
revoke all on function public.save_tournament(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_tournament(uuid, uuid, jsonb) to authenticated;

commit;
