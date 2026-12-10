-- The live weekly race of a group, the same in every Lobby (06/12/2026, DECISIONS 06/12 « MVP = parties d'équipe
-- uniquement, jamais la SoloQ », its finding: the current week's ranking was computed on each PC, so the Lobbys
-- disagreed). WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261206200000_rollback.sql. Test: scripts/test-group-live-awards.mjs (PGlite).
-- Needs 20261204120000_group_weekly_awards.sql (private.weekly_awards_players, private.award_week_end).
--
-- 1. private.weekly_awards_rule_max() raised to 4: the app's MVP_RULE_VERSION 4 (team games only, session customs
--    in, Solo/Duo out, the score read against games of the same result). Without it the server refuses the finished
--    weeks of the new rule (BAD_RULE) and keeps the rule-3 ones.
-- 2. group_live_awards: one row per group and week, the race (MVP / Grinder / Addicted ranking by puuid) the last PC
--    computed. Read: the group's members. Written only through public.submit_live_awards, which checks that the
--    caller is a member, the week is the current one (Europe/Paris) or the last one until 24 h after its end (when
--    the finished result takes over), the rule is at most the server's max, the roster sent is the group's players
--    with a verified puuid (the race was computed with it), every ranked puuid is one of them, and the sizes.
--    The latest computed_at wins: a row is replaced by a newer computation (never by an older rule's, always by a
--    newer rule's). computed_at is the sender's, within the last 2 h and at most 5 min ahead, and stored as
--    least(computed_at, now()) (Cyber LA1: a clock set ahead can no longer pin a row against honest computations).
--    Anti-abuse (Cyber LA2): each member calls it at most once a minute per group and week, whoever wrote the stored
--    row (private.live_awards_calls; a faster call answers the stored row unchanged, before any other work); each
--    ranking holds at most 20 entries, values within ±100,000, games 0–1,000.
--    It answers the row held, which the app shows.
--
-- The race is computed by a member's app, like the finished weeks: a member could publish a false race; the stake is
-- a card frame for a few minutes (the next honest computation replaces it, the finished week is computed again),
-- computed_by records who wrote it. No Realtime publication (the apps read it every few minutes). Cost: one row of a
-- few KB per group and week, written at most every 30 min per open app. No cron: rows older than 8 weeks are deleted
-- at the next write of the group.

-- ── 1. The rule ─────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function private.weekly_awards_rule_max()
returns integer
language sql immutable set search_path = ''
as $$ select 4 $$;
revoke all on function private.weekly_awards_rule_max() from public, anon, authenticated;

-- ── 2. The live race ────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.group_live_awards (
  group_id      uuid not null references public.groups (id) on delete cascade,
  week_key      date not null check (extract(isodow from week_key) = 1),
  race          jsonb not null check (jsonb_typeof(race) = 'object'),
  roster_puuids text[] not null check (cardinality(roster_puuids) between 1 and 50),
  rule_version  integer not null check (rule_version between 1 and 1000),
  computed_by   uuid references auth.users (id) on delete set null,
  computed_at   timestamptz not null,
  written_at    timestamptz not null default now(),
  primary key (group_id, week_key)
);
create index if not exists group_live_awards_computed_by_idx on public.group_live_awards (computed_by);

-- Cyber LA2: the last call of each member per group and week (no client access; the function's own bookkeeping).
create table if not exists private.live_awards_calls (
  user_id   uuid not null references auth.users (id) on delete cascade,
  group_id  uuid not null references public.groups (id) on delete cascade,
  week_key  date not null,
  called_at timestamptz not null default now(),
  primary key (user_id, group_id, week_key)
);
revoke all on table private.live_awards_calls from public, anon, authenticated;

alter table public.group_live_awards enable row level security;
revoke all on table public.group_live_awards from public, anon, authenticated;
grant select on table public.group_live_awards to authenticated;
drop policy if exists group_live_awards_select on public.group_live_awards;
create policy group_live_awards_select on public.group_live_awards for select to authenticated
  using (private.group_role(group_id) is not null);

create or replace function public.submit_live_awards(
  p_group uuid, p_week date, p_roster text[], p_rule integer, p_race jsonb, p_computed_at timestamptz
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_current date := date_trunc('week', (now() at time zone 'Europe/Paris'))::date;
  v_roster  text[];
  v_kind    text;
  v_list    jsonb;
  v_clean   jsonb := '{}'::jsonb;
  v_at      timestamptz := least(p_computed_at, now());
  v_calls   integer;
begin
  if v_uid is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  if p_week is null then
    raise exception 'BAD_WEEK' using errcode = '22023';
  end if;

  -- Cyber LA2: once a minute per member, group and week, whoever wrote the stored row; a faster call changes nothing.
  insert into private.live_awards_calls as c (user_id, group_id, week_key, called_at)
  values (v_uid, p_group, p_week, now())
  on conflict (user_id, group_id, week_key) do update set called_at = now()
    where c.called_at <= now() - interval '1 minute';
  get diagnostics v_calls = row_count;
  if v_calls = 0 then
    return (
      select jsonb_build_object('week_key', a.week_key, 'race', a.race, 'roster_puuids', to_jsonb(a.roster_puuids),
                                'rule_version', a.rule_version, 'computed_at', a.computed_at)
      from public.group_live_awards a
      where a.group_id = p_group and a.week_key = p_week
    );
  end if;
  if extract(isodow from p_week) <> 1
     or not (p_week = v_current or (p_week = v_current - 7 and now() < private.award_week_end(p_week) + interval '24 hours')) then
    raise exception 'BAD_WEEK' using errcode = '22023';
  end if;
  if p_rule is null or p_rule not between 1 and private.weekly_awards_rule_max() then
    raise exception 'BAD_RULE' using errcode = '22023';
  end if;
  if p_computed_at is null or p_computed_at < now() - interval '2 hours' or p_computed_at > now() + interval '5 minutes' then
    raise exception 'BAD_TIME' using errcode = '22023';
  end if;

  -- The roster sent must be the group's players with a verified puuid (a player still unverified is not ranked).
  select array_agg(distinct w.puuid order by w.puuid) filter (where w.puuid is not null) into v_roster
  from private.weekly_awards_players(p_group) w;
  if v_roster is null then
    raise exception 'ROSTER_EMPTY' using errcode = '22023';
  end if;
  if p_roster is null or (select array_agg(distinct x order by x) from unnest(p_roster) x) is distinct from v_roster then
    raise exception 'ROSTER_CHANGED' using errcode = '22023';
  end if;

  -- Exactly mvp, grinder, addicted: each a ranking of roster players, rebuilt with puuid, value and games only.
  if p_race is null or jsonb_typeof(p_race) <> 'object'
     or (select count(*) from jsonb_object_keys(p_race) k) <> 3
     or (select count(*) from jsonb_object_keys(p_race) k where k in ('mvp', 'grinder', 'addicted')) <> 3 then
    raise exception 'BAD_RACE' using errcode = '22023';
  end if;
  foreach v_kind in array array['mvp', 'grinder', 'addicted'] loop
    v_list := p_race -> v_kind;
    if jsonb_typeof(v_list) <> 'array' or jsonb_array_length(v_list) > 20
       or exists (
         select 1 from jsonb_array_elements(v_list) e
         where jsonb_typeof(e) <> 'object'
            or not coalesce((e->>'puuid') = any (v_roster), false)
            or jsonb_typeof(e->'value') is distinct from 'number'
            or jsonb_typeof(e->'games') is distinct from 'number'
            or abs((e->>'value')::numeric) > 100000
            or (e->>'games')::numeric not between 0 and 1000
       )
       or (select count(distinct e->>'puuid') from jsonb_array_elements(v_list) e) <> jsonb_array_length(v_list) then
      raise exception 'BAD_RACE' using errcode = '22023';
    end if;
    v_clean := v_clean || jsonb_build_object(v_kind, (
      select coalesce(jsonb_agg(jsonb_build_object(
               'puuid', e->>'puuid',
               'value', round((e->>'value')::numeric, 1),
               'games', round((e->>'games')::numeric)::integer) order by n), '[]'::jsonb)
      from jsonb_array_elements(v_list) with ordinality as t(e, n)));
  end loop;

  -- Cyber LA1: computed_at never ahead of the server's clock, so a later honest computation always wins.
  insert into public.group_live_awards as a (group_id, week_key, race, roster_puuids, rule_version, computed_by, computed_at)
  values (p_group, p_week, v_clean, v_roster, p_rule, v_uid, v_at)
  on conflict (group_id, week_key) do update
    set race = excluded.race, roster_puuids = excluded.roster_puuids, rule_version = excluded.rule_version,
        computed_by = excluded.computed_by, computed_at = excluded.computed_at, written_at = now()
    where a.rule_version < excluded.rule_version
       or (a.rule_version = excluded.rule_version and a.computed_at < excluded.computed_at);
  delete from public.group_live_awards a where a.group_id = p_group and a.week_key < v_current - 56;
  delete from private.live_awards_calls c where c.called_at < now() - interval '1 day';

  return (
    select jsonb_build_object('week_key', a.week_key, 'race', a.race, 'roster_puuids', to_jsonb(a.roster_puuids),
                              'rule_version', a.rule_version, 'computed_at', a.computed_at)
    from public.group_live_awards a
    where a.group_id = p_group and a.week_key = p_week
  );
end;
$$;
revoke all on function public.submit_live_awards(uuid, date, text[], integer, jsonb, timestamptz) from public, anon;
grant execute on function public.submit_live_awards(uuid, date, text[], integer, jsonb, timestamptz) to authenticated;
