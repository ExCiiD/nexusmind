-- The weekly awards of a group, the same on every PC (04/12/2026, DECISIONS 04/12 « Cadres MVP / Grinder / Addicted
-- identiques pour tout le groupe », docs/notes/RAPPORT_CADRES_HEBDO_04-12.md). WRITTEN, NOT APPLIED: Cyber review,
-- then the user's go. Re-runnable. Rollback: supabase/rollback/20261204120000_rollback.sql. No Realtime publication.
--
-- Before: each PC computed the MVP / Grinder / Addicted of a week alone, with its own copy of the roster and its own
-- rank readings, then froze it. The same week went to three different players on three PCs.
--
-- 1. private.weekly_awards_players(group): the players of the group, the same list for every member (whatever they
--    may read of the trials): the members who play (role 'player', or the owner who also plays: permissions.
--    playsInGroup) and the team's guests (not merged; starter or sub, or a trial invited / in progress:
--    tryoutsLogic.guestCountsForTeam as the staff sees it). puuid null: the player has no verified puuid yet.
--    public.weekly_awards_roster(group) gives it to a member: { players: [{ puuid, platform }], missing }.
-- 2. group_weekly_awards: one row per group, award and week (week_key: the Monday, weeks in Europe/Paris, the
--    app's AWARD_WEEK_TZ). Read: the group's members. Written only through public.submit_weekly_awards, which checks
--    that the caller is a member, the week ended at least 24 h ago (every PC had time to send its readings) and is
--    at most 6 weeks old, the roster is COMPLETE (no player without a verified puuid) and is the one sent (the
--    result was computed with it), the winners and rankings are players of that roster, and the sizes. The first
--    result stays (on conflict do nothing); only a higher rule_version replaces it (an older app never overwrites a
--    newer rule). It answers the rows held for that week, which every app stores in place of its own.
-- 3. group_rank_readings: the Solo/Duo rank readings every PC takes of the group's players (Riot keeps no LP history:
--    the Grinder needs them), put together: one row per state of a player's rank (ladder, wins, losses), from the
--    first time any PC saw it (taken_at) to the last (seen_at). Read: the group's members. Written only through
--    public.submit_rank_readings (members, roster's players only, 200 rows, dates bounded, at most 10,000 rows per
--    group). Kept 42 days; the readings of a player who is neither a member nor a guest of the group any more are
--    forgotten at the next write (a player only waiting for their puuid to be verified again keeps them; the app
--    reads the roster's players only).
--
-- Cyber review 04/12 (docs/AUDIT_SECURITE.md): W2 the rule version is capped by the server
-- (private.weekly_awards_rule_max(), raised by a migration with each new rule: a member cannot freeze a false result
-- with a far rule version); W3 at most 10,000 readings per group; W4 the purge forgets only the puuids that left the
-- group (an empty roster for a moment no longer wipes the group's readings). W1 accepted: a player can tell that a
-- guest without a lineup is on trial (the shared roster counts the trials), one bit, no status nor notes.
--
-- A puuid here is the one the Riot API gives the app (the same as group_members.puuid, group_guest_players.puuid),
-- never the client's raw puuid (Cyber M1). The results are computed by a member's app: a member could send a false
-- result first; the stake is a card frame, the roster checks bound it, computed_by records who wrote it.
-- Cost: a few KB per group and week (3 rows), about a hundred readings a day per group kept 42 days. No cron.

-- ── 1. The roster ────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function private.weekly_awards_players(p_group uuid)
returns table (puuid text, platform text)
language sql stable security definer set search_path = ''
as $$
  select case when m.puuid_status = 'verified' then m.puuid end, null::text
  from public.group_members m
  where m.group_id = p_group
    and (m.role = 'player' or (m.role = 'owner' and coalesce(m.also_plays, false)))
  union all
  select case when g.puuid_status = 'verified' then g.puuid end, g.platform
  from public.group_guest_players g
  where g.group_id = p_group
    and g.merged_user_id is null
    and (
      g.lineup in ('starter', 'sub')
      or exists (
        select 1 from public.trial_candidates t
        where t.guest_id = g.id and t.group_id = p_group and t.status in ('invited', 'trialing')
      )
    )
$$;
revoke all on function private.weekly_awards_players(uuid) from public, anon, authenticated;

-- The end of a week in the award time zone (the app's weeklyAwardsCore.AWARD_WEEK_TZ: change both together).
create or replace function private.award_week_end(p_week date)
returns timestamptz
language sql stable set search_path = ''
as $$ select ((p_week + 7)::timestamp at time zone 'Europe/Paris') $$;
revoke all on function private.award_week_end(date) from public, anon, authenticated;

-- W2: the highest rule the server accepts, the app's weeklyAwardsCore.MVP_RULE_VERSION. Raised by a migration with
-- each new rule (create or replace): a result under a higher rule than this is refused (BAD_RULE).
create or replace function private.weekly_awards_rule_max()
returns integer
language sql immutable set search_path = ''
as $$ select 3 $$;
revoke all on function private.weekly_awards_rule_max() from public, anon, authenticated;

create or replace function public.weekly_awards_roster(p_group uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('puuid', p.puuid, 'platform', p.platform) order by p.puuid)
      from (
        select distinct on (w.puuid) w.puuid, w.platform
        from private.weekly_awards_players(p_group) w
        where w.puuid is not null
        order by w.puuid, w.platform nulls last
      ) p
    ), '[]'::jsonb),
    'missing', (select count(*) from private.weekly_awards_players(p_group) w where w.puuid is null)
  );
end;
$$;
revoke all on function public.weekly_awards_roster(uuid) from public, anon;
grant execute on function public.weekly_awards_roster(uuid) to authenticated;

-- ── 2. The results ───────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.group_weekly_awards (
  group_id      uuid not null references public.groups (id) on delete cascade,
  week_key      date not null check (extract(isodow from week_key) = 1),
  kind          text not null check (kind in ('mvp', 'grinder', 'addicted')),
  winner_puuid  text check (winner_puuid is null or winner_puuid ~ '^[A-Za-z0-9_-]{20,100}$'),
  value         numeric(9, 1) check (value is null or value between -100000 and 100000),
  games         integer check (games is null or games between 0 and 1000),
  race          jsonb not null default '[]'::jsonb check (jsonb_typeof(race) = 'array' and jsonb_array_length(race) <= 20),
  roster_puuids text[] not null check (cardinality(roster_puuids) between 1 and 50),
  rule_version  integer not null check (rule_version between 1 and 1000),
  computed_by   uuid references auth.users (id) on delete set null,
  computed_at   timestamptz not null default now(),
  primary key (group_id, kind, week_key)
);
create index if not exists group_weekly_awards_computed_by_idx on public.group_weekly_awards (computed_by);

alter table public.group_weekly_awards enable row level security;
revoke all on table public.group_weekly_awards from public, anon, authenticated;
grant select on table public.group_weekly_awards to authenticated;
drop policy if exists group_weekly_awards_select on public.group_weekly_awards;
create policy group_weekly_awards_select on public.group_weekly_awards for select to authenticated
  using (private.group_role(group_id) is not null);

create or replace function public.submit_weekly_awards(p_group uuid, p_week date, p_roster text[], p_rule integer, p_rows jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_roster  text[];
  v_missing integer;
  v_row     jsonb;
  v_winner  text;
  v_race    jsonb;
begin
  if v_uid is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  if p_week is null or extract(isodow from p_week) <> 1
     or p_week < (now() at time zone 'Europe/Paris')::date - 42 then
    raise exception 'BAD_WEEK' using errcode = '22023';
  end if;
  if now() < private.award_week_end(p_week) + interval '24 hours' then
    raise exception 'WEEK_NOT_FINISHED' using errcode = '22023';
  end if;
  if p_rule is null or p_rule not between 1 and private.weekly_awards_rule_max() then
    raise exception 'BAD_RULE' using errcode = '22023';
  end if;

  -- The roster must be complete, and the one the result was computed with.
  select array_agg(distinct w.puuid order by w.puuid) filter (where w.puuid is not null),
         count(*) filter (where w.puuid is null)
    into v_roster, v_missing
  from private.weekly_awards_players(p_group) w;
  if v_missing > 0 or v_roster is null then
    raise exception 'ROSTER_INCOMPLETE' using errcode = '22023';
  end if;
  if p_roster is null or (select array_agg(distinct x order by x) from unnest(p_roster) x) is distinct from v_roster then
    raise exception 'ROSTER_CHANGED' using errcode = '22023';
  end if;

  -- Exactly the three awards, once each.
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) <> 3
     or (select count(distinct r->>'kind') from jsonb_array_elements(p_rows) r
         where jsonb_typeof(r) = 'object' and r->>'kind' in ('mvp', 'grinder', 'addicted')) <> 3 then
    raise exception 'BAD_ROWS' using errcode = '22023';
  end if;

  for v_row in select r from jsonb_array_elements(p_rows) r loop
    v_winner := v_row->>'winner_puuid';
    if v_winner is not null and not (v_winner = any (v_roster)) then
      raise exception 'BAD_WINNER' using errcode = '22023';
    end if;
    if v_winner is not null and (jsonb_typeof(v_row->'value') is distinct from 'number' or jsonb_typeof(v_row->'games') is distinct from 'number') then
      raise exception 'BAD_ROWS' using errcode = '22023';
    end if;
    v_race := coalesce(v_row->'race', '[]'::jsonb);
    if jsonb_typeof(v_race) <> 'array' or jsonb_array_length(v_race) > 20
       or exists (
         select 1 from jsonb_array_elements(v_race) e
         where jsonb_typeof(e) <> 'object'
            or not coalesce((e->>'puuid') = any (v_roster), false)
            or jsonb_typeof(e->'value') is distinct from 'number'
            or jsonb_typeof(e->'games') is distinct from 'number'
            or abs((e->>'value')::numeric) > 100000
            or (e->>'games')::numeric not between 0 and 1000
       ) then
      raise exception 'BAD_RACE' using errcode = '22023';
    end if;

    insert into public.group_weekly_awards as a
      (group_id, week_key, kind, winner_puuid, value, games, race, roster_puuids, rule_version, computed_by)
    values (
      p_group, p_week, v_row->>'kind', v_winner,
      case when v_winner is null then null else round((v_row->>'value')::numeric, 1) end,
      case when v_winner is null then null else round((v_row->>'games')::numeric)::integer end,
      -- Stored rebuilt: only puuid, value and games, in the order sent.
      (select coalesce(jsonb_agg(jsonb_build_object(
                 'puuid', e->>'puuid',
                 'value', round((e->>'value')::numeric, 1),
                 'games', round((e->>'games')::numeric)::integer) order by n), '[]'::jsonb)
       from jsonb_array_elements(v_race) with ordinality as t(e, n)),
      v_roster, p_rule, v_uid
    )
    on conflict (group_id, kind, week_key) do update
      set winner_puuid = excluded.winner_puuid, value = excluded.value, games = excluded.games, race = excluded.race,
          roster_puuids = excluded.roster_puuids, rule_version = excluded.rule_version,
          computed_by = excluded.computed_by, computed_at = now()
      where a.rule_version < excluded.rule_version;
  end loop;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'kind', a.kind, 'week_key', a.week_key, 'winner_puuid', a.winner_puuid, 'value', a.value, 'games', a.games,
             'race', a.race, 'roster_puuids', to_jsonb(a.roster_puuids), 'rule_version', a.rule_version)), '[]'::jsonb)
    from public.group_weekly_awards a
    where a.group_id = p_group and a.week_key = p_week
  );
end;
$$;
revoke all on function public.submit_weekly_awards(uuid, date, text[], integer, jsonb) from public, anon;
grant execute on function public.submit_weekly_awards(uuid, date, text[], integer, jsonb) to authenticated;

-- ── 3. The rank readings ─────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.group_rank_readings (
  group_id uuid not null references public.groups (id) on delete cascade,
  puuid    text not null check (puuid ~ '^[A-Za-z0-9_-]{20,100}$'),
  queue    text not null default 'solo' check (queue = 'solo'),
  ladder   integer not null check (ladder between 0 and 100000),
  wins     integer not null check (wins between 0 and 100000),
  losses   integer not null check (losses between 0 and 100000),
  taken_at timestamptz not null,
  seen_at  timestamptz not null,
  check (seen_at >= taken_at),
  primary key (group_id, puuid, queue, ladder, wins, losses)
);
create index if not exists group_rank_readings_seen_idx on public.group_rank_readings (group_id, seen_at);

alter table public.group_rank_readings enable row level security;
revoke all on table public.group_rank_readings from public, anon, authenticated;
grant select on table public.group_rank_readings to authenticated;
drop policy if exists group_rank_readings_select on public.group_rank_readings;
create policy group_rank_readings_select on public.group_rank_readings for select to authenticated
  using (private.group_role(group_id) is not null);

create or replace function public.submit_rank_readings(p_group uuid, p_rows jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_roster text[];
  v_count  integer;
begin
  if (select auth.uid()) is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200
     or exists (
       select 1 from jsonb_array_elements(p_rows) r
       where jsonb_typeof(r) <> 'object'
          or jsonb_typeof(r->'puuid') is distinct from 'string'
          or jsonb_typeof(r->'ladder') is distinct from 'number'
          or jsonb_typeof(r->'wins') is distinct from 'number'
          or jsonb_typeof(r->'losses') is distinct from 'number'
          or jsonb_typeof(r->'taken_at') is distinct from 'string'
          or jsonb_typeof(r->'seen_at') is distinct from 'string'
          or (r->>'taken_at')::timestamptz < now() - interval '42 days'
          or (r->>'seen_at')::timestamptz > now() + interval '5 minutes'
          or (r->>'seen_at')::timestamptz < (r->>'taken_at')::timestamptz
     ) then
    raise exception 'BAD_ROWS' using errcode = '22023';
  end if;

  select array_agg(distinct w.puuid) filter (where w.puuid is not null) into v_roster
  from private.weekly_awards_players(p_group) w;

  -- Kept 42 days; a player who is neither a member nor a guest of the group any more is forgotten (W4: not one only
  -- waiting for their puuid to be verified again, nor the whole group when the roster is empty for a moment).
  delete from public.group_rank_readings g
  where g.group_id = p_group
    and (
      g.seen_at < now() - interval '42 days'
      or (
        not exists (select 1 from public.group_members m where m.group_id = p_group and m.puuid = g.puuid)
        and not exists (select 1 from public.group_guest_players x where x.group_id = p_group and x.puuid = g.puuid)
      )
    );

  if v_roster is null then
    return 0;
  end if;

  -- W3: at most 10,000 readings per group (about 4,200 in normal use over 42 days).
  if (select count(*) from public.group_rank_readings g where g.group_id = p_group) >= 10000 then
    raise exception 'TOO_MANY_READINGS' using errcode = '54000';
  end if;

  -- Readings of players outside the roster are left out; one row per state (a batch may hold it twice).
  insert into public.group_rank_readings as g (group_id, puuid, queue, ladder, wins, losses, taken_at, seen_at)
  select p_group, s.puuid, 'solo', s.ladder, s.wins, s.losses, min(s.taken_at), max(s.seen_at)
  from (
    select r->>'puuid' as puuid,
           (r->>'ladder')::integer as ladder, (r->>'wins')::integer as wins, (r->>'losses')::integer as losses,
           (r->>'taken_at')::timestamptz as taken_at, (r->>'seen_at')::timestamptz as seen_at
    from jsonb_array_elements(p_rows) r
  ) s
  where s.puuid = any (v_roster)
  group by s.puuid, s.ladder, s.wins, s.losses
  on conflict (group_id, puuid, queue, ladder, wins, losses) do update
    set taken_at = least(g.taken_at, excluded.taken_at),
        seen_at  = greatest(g.seen_at, excluded.seen_at);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.submit_rank_readings(uuid, jsonb) from public, anon;
grant execute on function public.submit_rank_readings(uuid, jsonb) to authenticated;
