-- Rollback of 20261129235000_guest_games_details (champion, K/D/A and teammates of a guest's team games). Wrapped in
-- one transaction (begin / commit). What is lost: those details only. The games themselves, their count of teammates
-- and their result stay. record_guest_games goes back to the 20261129200000 version (a game already recorded is left
-- as it is). An older desktop keeps working before and after: it never sends the details.
-- No semicolon inside a comment.

begin;

create or replace function public.record_guest_games(p_group uuid, p_games jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_added int;
begin
  if v_uid is null or not private.can_manage_roster(p_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_games is null or jsonb_typeof(p_games) <> 'array' or jsonb_array_length(p_games) > 200 then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  begin
    if exists (
      select 1 from jsonb_array_elements(p_games) g
      where jsonb_typeof(g) <> 'object' or not exists (
        select 1 from public.group_guest_players gp
        where gp.id = (g ->> 'guest_id')::uuid and gp.group_id = p_group and gp.merged_user_id is null
      )
    ) then
      raise exception 'NOT_FOUND' using errcode = 'P0002';
    end if;
    insert into public.group_guest_games (guest_id, group_id, match_id, queue_id, played_at, win, teammates, reported_by)
    select (g ->> 'guest_id')::uuid, p_group, g ->> 'match_id', (g ->> 'queue_id')::int,
           (g ->> 'played_at')::timestamptz, (g ->> 'win')::boolean, (g ->> 'teammates')::int, v_uid
    from jsonb_array_elements(p_games) g
    on conflict (guest_id, match_id) do nothing;
    get diagnostics v_added = row_count;
  exception
    when check_violation or not_null_violation or invalid_text_representation or datetime_field_overflow
      or invalid_datetime_format or numeric_value_out_of_range then
      raise exception 'INVALID' using errcode = '22023';
  end;
  return v_added;
end;
$$;
revoke all on function public.record_guest_games(uuid, jsonb) from public, anon;
grant execute on function public.record_guest_games(uuid, jsonb) to authenticated;

alter table public.group_guest_games drop constraint if exists group_guest_games_teammates_detail_check;
alter table public.group_guest_games drop constraint if exists group_guest_games_kda_check;
alter table public.group_guest_games drop constraint if exists group_guest_games_champion_check;
alter table public.group_guest_games
  drop column if exists teammate_names,
  drop column if exists teammate_puuids,
  drop column if exists assists,
  drop column if exists deaths,
  drop column if exists kills,
  drop column if exists champion;

drop function if exists private.guest_game_teammates_ok(text[], text[], int);

commit;
