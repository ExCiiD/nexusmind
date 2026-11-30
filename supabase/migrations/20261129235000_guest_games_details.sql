-- Team games of a trial file, with details (29/11/2026, UI/UX review T-6, mockup tryouts-1).
-- docs/contracts/tryouts.md, section "Parties en équipe".
--
-- Each team game of a guest shows the guest's champion, their K/D/A and the group's teammates in that game.
-- Until now public.group_guest_games only kept the count of teammates. The staff's desktop already reads those
-- matches from its local cache when it detects the games (zero Riot call), so it sends the details with them.
--
-- New nullable columns (rows recorded before stay valid, the screen shows "—"):
--   champion          Data Dragon id of the guest's champion (MonkeyKing for Wukong)
--   kills, deaths, assists
--   teammate_puuids   puuids of the group's players on the guest's side (the guest not counted), as many as
--                     teammates. They are the members' verified puuids and the other guests' puuids, already
--                     readable by the group in group_members and group_guest_players.
--   teammate_names    their Riot game name as seen in that match, same order. Only a fallback: the screen shows the
--                     roster's current name for the puuid first, this one for a player who has left the group.
--
-- record_guest_games stays staff only (owner, coach, manager) and validated. It now also fills the details of a game
-- recorded before without them (never overwrites details already there), so the next detection run completes the
-- old rows from the cache. The table is still written only by this function (no insert or update grant).
-- No semicolon inside a comment.

-- Teammates arrays: both null, or both of `teammates` elements, puuids in Riot's alphabet, names of 1 to 32
-- printable characters. Immutable so it can back a check constraint.
create or replace function private.guest_game_teammates_ok(p_puuids text[], p_names text[], p_count int)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_puuids is null and p_names is null then true
    when p_puuids is null or p_names is null then false
    when array_ndims(p_puuids) <> 1 or array_ndims(p_names) <> 1 then false
    when cardinality(p_puuids) <> p_count or cardinality(p_names) <> p_count then false
    else not exists (select 1 from unnest(p_puuids) u where u is null or u !~ '^[A-Za-z0-9_-]{30,100}$')
     and not exists (select 1 from unnest(p_names) n where n is null or char_length(n) not between 1 and 32 or n ~ '[[:cntrl:]]')
  end
$$;
revoke all on function private.guest_game_teammates_ok(text[], text[], int) from public, anon, authenticated;

alter table public.group_guest_games
  add column if not exists champion text,
  add column if not exists kills smallint,
  add column if not exists deaths smallint,
  add column if not exists assists smallint,
  add column if not exists teammate_puuids text[],
  add column if not exists teammate_names text[];

alter table public.group_guest_games drop constraint if exists group_guest_games_champion_check;
alter table public.group_guest_games add constraint group_guest_games_champion_check
  check (champion is null or champion ~ '^[A-Za-z0-9_]{1,30}$');
alter table public.group_guest_games drop constraint if exists group_guest_games_kda_check;
alter table public.group_guest_games add constraint group_guest_games_kda_check
  check ((kills is null and deaths is null and assists is null)
    or (kills is not null and deaths is not null and assists is not null
        and kills between 0 and 200 and deaths between 0 and 200 and assists between 0 and 200));
alter table public.group_guest_games drop constraint if exists group_guest_games_teammates_detail_check;
alter table public.group_guest_games add constraint group_guest_games_teammates_detail_check
  check (private.guest_game_teammates_ok(teammate_puuids, teammate_names, teammates));

-- Games found with the team, written by the staff's desktop. p_games: a JSON array (200 at most) of
-- { guest_id, match_id, queue_id, played_at, win, teammates, champion, kills, deaths, assists, teammate_puuids,
-- teammate_names }, the details optional. A game already recorded keeps what it has, its missing details are filled.
-- Returns how many rows were added or completed. Every guest must be an unmerged guest of p_group.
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
    -- The arrays must be JSON arrays of strings (a string or an object would slip through the cast otherwise).
    if exists (
      select 1 from jsonb_array_elements(p_games) g
      where (g ? 'teammate_puuids' and jsonb_typeof(g -> 'teammate_puuids') not in ('array', 'null'))
         or (g ? 'teammate_names' and jsonb_typeof(g -> 'teammate_names') not in ('array', 'null'))
         or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(g -> 'teammate_puuids') = 'array' then g -> 'teammate_puuids' else '[]'::jsonb end) e where jsonb_typeof(e) <> 'string')
         or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(g -> 'teammate_names') = 'array' then g -> 'teammate_names' else '[]'::jsonb end) e where jsonb_typeof(e) <> 'string')
    ) then
      raise exception 'INVALID' using errcode = '22023';
    end if;
    insert into public.group_guest_games as gg (guest_id, group_id, match_id, queue_id, played_at, win, teammates,
                                                 champion, kills, deaths, assists, teammate_puuids, teammate_names, reported_by)
    select (g ->> 'guest_id')::uuid, p_group, g ->> 'match_id', (g ->> 'queue_id')::int,
           (g ->> 'played_at')::timestamptz, (g ->> 'win')::boolean, (g ->> 'teammates')::int,
           nullif(g ->> 'champion', ''), (g ->> 'kills')::smallint, (g ->> 'deaths')::smallint, (g ->> 'assists')::smallint,
           case when jsonb_typeof(g -> 'teammate_puuids') = 'array'
                then array(select jsonb_array_elements_text(g -> 'teammate_puuids')) end,
           case when jsonb_typeof(g -> 'teammate_names') = 'array'
                then array(select jsonb_array_elements_text(g -> 'teammate_names')) end,
           v_uid
    -- One row per game: an upsert cannot touch the same row twice in one statement. Cyber G3: the copy kept is fixed,
    -- the one with the most details, then the first sent.
    from (select distinct on (e ->> 'guest_id', e ->> 'match_id') e as g
          from jsonb_array_elements(p_games) with ordinality as a(e, n)
          order by e ->> 'guest_id', e ->> 'match_id',
                   (e ->> 'champion') is null, (e ->> 'kills') is null, jsonb_typeof(e -> 'teammate_puuids') is distinct from 'array', n) s
    on conflict (guest_id, match_id) do update set
      champion        = coalesce(gg.champion, excluded.champion),
      kills           = case when gg.kills is null then excluded.kills else gg.kills end,
      deaths          = case when gg.kills is null then excluded.deaths else gg.deaths end,
      assists         = case when gg.kills is null then excluded.assists else gg.assists end,
      teammate_puuids = case when gg.teammate_puuids is null and excluded.teammates = gg.teammates then excluded.teammate_puuids else gg.teammate_puuids end,
      teammate_names  = case when gg.teammate_puuids is null and excluded.teammates = gg.teammates then excluded.teammate_names else gg.teammate_names end
    where (gg.champion is null and excluded.champion is not null)
       or (gg.kills is null and excluded.kills is not null)
       or (gg.teammate_puuids is null and excluded.teammate_puuids is not null and excluded.teammates = gg.teammates);
    get diagnostics v_added = row_count;
  exception
    when check_violation or not_null_violation or invalid_text_representation or datetime_field_overflow
      or invalid_datetime_format or numeric_value_out_of_range or cardinality_violation then
      raise exception 'INVALID' using errcode = '22023';
  end;
  return v_added;
end;
$$;
revoke all on function public.record_guest_games(uuid, jsonb) from public, anon;
grant execute on function public.record_guest_games(uuid, jsonb) to authenticated;
