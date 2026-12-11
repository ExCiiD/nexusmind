-- 17/12/2026 (Drafter Ascend, lot 11: SPEC_DRAFTER_11-12.md, 6.8). WRITTEN, NOT APPLIED: Cyber review, then the user's go.
-- Rollback: supabase/rollback/20261217000000_rollback.sql. Additive only. Re-runnable.
--
-- What it adds
--   1. public.draft_preps: one preparation = the meeting with an opponent (Draft Sim > Préparation, mockups 13d, 13i, 13j).
--        - threats   the row « Menaces de <adversaire> », [{champion, role?, priority, note?}], 10 at most
--        - scenarios the plans (8 at most), each in mode simulation (the 20 steps of DRAFT_SEQUENCE, us or them) or free
--                    (our_picks, their_picks, our_bans, their_bans, 5 slots each, a slot may stay null)
--        - switch    the one point where the room changes plan (« à son pick 2 : Azir -> Plan A, Viego -> Plan B, autre -> Plan C »)
--        - active    « Actif en salle »: only an active preparation is a candidate in the draft room (lot 8)
--      Answers and synergies are NEVER stored here: they live in the team library draft_answers (lot 7).
--      Members read, the staff writes (same rights as team_drafts and draft_answers).
--   2. public.draft_prep_suggestions: what a player proposes (a pick in a plan, a whole plan, a threat). Shown greyed until a
--      staff keeps it (keep_prep_suggestion) or refuses it (delete). The draft room never reads this table, so a suggestion
--      cannot reach the help. Members read, a member inserts as themself, the author or the staff deletes, nobody updates.
--      A guard trigger checks the group, the payload against the targeted preparation, and caps open suggestions at 10 per
--      player and per group.
--   3. public.keep_prep_suggestion(id): SECURITY INVOKER. Moves the suggestion into draft_preps and deletes it, in one
--      transaction. A player is refused (explicit staff check, and the staff-only RLS of draft_preps behind it).
--   4. Realtime on both tables (postgres_changes, under their RLS).
--   5. One-time copy of team_drafts into inactive preparations (one free plan each). team_drafts, the local DraftPrep and
--      team_session_drafts stay as they are.
-- Champion keys are Data Dragon ids, the same pattern as draft_log.actions (^[A-Za-z0-9]{1,32}$).
-- No semicolon inside a comment.

begin;

-- 1. Validators ----------------------------------------------------------------------------------------------------------

create or replace function private.is_prep_champion(p jsonb)
returns boolean language sql immutable set search_path = ''
as $$ select jsonb_typeof(p) = 'string' and (p #>> '{}') ~ '^[A-Za-z0-9]{1,32}$' $$;
revoke all on function private.is_prep_champion(jsonb) from public, anon;
grant execute on function private.is_prep_champion(jsonb) to authenticated;

-- One threat of the row « Menaces de <adversaire> ».
create or replace function private.is_prep_threat(e jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_typeof(e) = 'object'
    and not exists (select 1 from jsonb_object_keys(e) k where k not in ('champion', 'role', 'priority', 'note'))
    and private.is_prep_champion(e -> 'champion')
    and (not (e ? 'role') or e -> 'role' = 'null'::jsonb or (e ->> 'role') in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'))
    and jsonb_typeof(e -> 'priority') = 'number' and (e ->> 'priority') in ('1', '2', '3')
    and (not (e ? 'note') or e -> 'note' = 'null'::jsonb or (jsonb_typeof(e -> 'note') = 'string' and length(e ->> 'note') <= 200)), false)
$$;
revoke all on function private.is_prep_threat(jsonb) from public, anon;
grant execute on function private.is_prep_threat(jsonb) to authenticated;

create or replace function private.is_prep_threats(p jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 10
    and not exists (select 1 from jsonb_array_elements(p) e where not private.is_prep_threat(e))
    and (select count(distinct e ->> 'champion') from jsonb_array_elements(p) e) = jsonb_array_length(p), false)
$$;
revoke all on function private.is_prep_threats(jsonb) from public, anon;
grant execute on function private.is_prep_threats(jsonb) to authenticated;

-- One plan. Simulation: exactly the 20 steps of DRAFT_SEQUENCE (cloudflare/draft-room/src/sequence.ts) for its side (any: blue
-- is the reference), {step, kind, team, champion or null}. Free: four lists of 5 slots at most, a slot null or filled.
-- A champion appears once at most in a plan.
create or replace function private.is_prep_scenario(s jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_kinds text[] := array['ban','ban','ban','ban','ban','ban','pick','pick','pick','pick','pick','pick','ban','ban','ban','ban','pick','pick','pick','pick'];
  v_sides text[] := array['blue','red','blue','red','blue','red','blue','red','red','blue','blue','red','red','blue','red','blue','red','blue','blue','red'];
  v_ref text;
  v_list text;
  e jsonb;
  i int;
  v_champs text[] := '{}';
begin
  if jsonb_typeof(s) is distinct from 'object' then return false; end if;
  if exists (select 1 from jsonb_object_keys(s) k where k not in ('id', 'name', 'note', 'side', 'mode', 'actions', 'our_picks', 'their_picks', 'our_bans', 'their_bans')) then return false; end if;
  if jsonb_typeof(s -> 'id') is distinct from 'string' or (s ->> 'id') !~ '^[A-Za-z0-9_-]{1,40}$' then return false; end if;
  if jsonb_typeof(s -> 'name') is distinct from 'string' or length(btrim(s ->> 'name')) not between 1 and 60 then return false; end if;
  if s ? 'note' and s -> 'note' <> 'null'::jsonb and (jsonb_typeof(s -> 'note') <> 'string' or length(s ->> 'note') > 200) then return false; end if;
  if (s ->> 'side') is null or (s ->> 'side') not in ('blue', 'red', 'any') then return false; end if;

  if (s ->> 'mode') = 'simulation' then
    if s ?| array['our_picks', 'their_picks', 'our_bans', 'their_bans'] then return false; end if;
    if jsonb_typeof(s -> 'actions') is distinct from 'array' or jsonb_array_length(s -> 'actions') <> 20 then return false; end if;
    v_ref := case when s ->> 'side' = 'red' then 'red' else 'blue' end;
    for i in 0..19 loop
      e := (s -> 'actions') -> i;
      if jsonb_typeof(e) is distinct from 'object' then return false; end if;
      if exists (select 1 from jsonb_object_keys(e) k where k not in ('step', 'kind', 'team', 'champion')) then return false; end if;
      if jsonb_typeof(e -> 'step') is distinct from 'number' or (e ->> 'step') <> i::text then return false; end if;
      if (e ->> 'kind') is distinct from v_kinds[i + 1] then return false; end if;
      if (e ->> 'team') is distinct from (case when v_sides[i + 1] = v_ref then 'us' else 'them' end) then return false; end if;
      if not (e ? 'champion') then return false; end if;
      if e -> 'champion' <> 'null'::jsonb then
        if not private.is_prep_champion(e -> 'champion') or (e ->> 'champion') = any(v_champs) then return false; end if;
        v_champs := v_champs || (e ->> 'champion');
      end if;
    end loop;
  elsif (s ->> 'mode') = 'free' then
    if s ? 'actions' then return false; end if;
    foreach v_list in array array['our_picks', 'their_picks', 'our_bans', 'their_bans'] loop
      if jsonb_typeof(s -> v_list) is distinct from 'array' or jsonb_array_length(s -> v_list) > 5 then return false; end if;
      for e in select x.value from jsonb_array_elements(s -> v_list) x(value) loop
        if e = 'null'::jsonb then continue; end if;
        if v_list in ('our_picks', 'their_picks') then
          if jsonb_typeof(e) is distinct from 'object'
             or exists (select 1 from jsonb_object_keys(e) k where k not in ('champion', 'lane'))
             or not private.is_prep_champion(e -> 'champion')
             or (e ? 'lane' and e -> 'lane' <> 'null'::jsonb and (e ->> 'lane') not in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT')) then
            return false;
          end if;
          if (e ->> 'champion') = any(v_champs) then return false; end if;
          v_champs := v_champs || (e ->> 'champion');
        else
          if not private.is_prep_champion(e) or (e #>> '{}') = any(v_champs) then return false; end if;
          v_champs := v_champs || (e #>> '{}');
        end if;
      end loop;
    end loop;
  else
    return false;
  end if;
  return true;
end
$$;
revoke all on function private.is_prep_scenario(jsonb) from public, anon;
grant execute on function private.is_prep_scenario(jsonb) to authenticated;

create or replace function private.is_prep_scenarios(p jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 8
    and not exists (select 1 from jsonb_array_elements(p) e where not private.is_prep_scenario(e))
    and (select count(distinct e ->> 'id') from jsonb_array_elements(p) e) = jsonb_array_length(p), false)
$$;
revoke all on function private.is_prep_scenarios(jsonb) from public, anon;
grant execute on function private.is_prep_scenarios(jsonb) to authenticated;

-- The plan switch: {at: {team: 'them', kind: 'pick', index: 1..5}, cases: [{champion, scenario_id}] (8 at most, a champion
-- once), otherwise: scenario_id or null}. Every scenario_id names a plan of the same preparation.
create or replace function private.is_prep_switch(sw jsonb, p_scenarios jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select sw is null or sw = 'null'::jsonb or coalesce(
    jsonb_typeof(sw) = 'object'
    and not exists (select 1 from jsonb_object_keys(sw) k where k not in ('at', 'cases', 'otherwise'))
    and jsonb_typeof(sw -> 'at') = 'object'
    and not exists (select 1 from jsonb_object_keys(sw -> 'at') k where k not in ('team', 'kind', 'index'))
    and sw #>> '{at,team}' = 'them' and sw #>> '{at,kind}' = 'pick'
    and jsonb_typeof(sw #> '{at,index}') = 'number' and (sw #>> '{at,index}') in ('1', '2', '3', '4', '5')
    and jsonb_typeof(sw -> 'cases') = 'array' and jsonb_array_length(sw -> 'cases') between 1 and 8
    and not exists (
      select 1 from jsonb_array_elements(sw -> 'cases') c
      where jsonb_typeof(c) <> 'object'
         or exists (select 1 from jsonb_object_keys(c) k where k not in ('champion', 'scenario_id'))
         or not private.is_prep_champion(c -> 'champion')
         or jsonb_typeof(c -> 'scenario_id') <> 'string'
         or not exists (select 1 from jsonb_array_elements(p_scenarios) s where s ->> 'id' = c ->> 'scenario_id'))
    and (select count(distinct c ->> 'champion') from jsonb_array_elements(sw -> 'cases') c) = jsonb_array_length(sw -> 'cases')
    and (not (sw ? 'otherwise') or sw -> 'otherwise' = 'null'::jsonb
         or (jsonb_typeof(sw -> 'otherwise') = 'string'
             and exists (select 1 from jsonb_array_elements(p_scenarios) s where s ->> 'id' = sw ->> 'otherwise'))), false)
$$;
revoke all on function private.is_prep_switch(jsonb, jsonb) from public, anon;
grant execute on function private.is_prep_switch(jsonb, jsonb) to authenticated;

-- 2. draft_preps ---------------------------------------------------------------------------------------------------------

create table if not exists public.draft_preps (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups (id) on delete cascade,
  name            text not null check (length(btrim(name)) between 1 and 80),
  note            text check (note is null or length(note) <= 4000),
  position        int not null default 0 check (position between 0 and 10000),
  opponent_key    text check (opponent_key is null or length(opponent_key) between 1 and 80),
  opponent_name   text check (opponent_name is null or length(btrim(opponent_name)) between 1 and 80),
  event_id        uuid references public.calendar_events (id) on delete set null,
  active          boolean not null default true,
  threats         jsonb not null default '[]'::jsonb,
  scenarios       jsonb not null default '[]'::jsonb,
  switch          jsonb,
  -- The team_drafts row this preparation was copied from (step 5), so the copy never runs twice for one draft.
  legacy_draft_id uuid unique,
  updated_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint draft_preps_threats_check check (private.is_prep_threats(threats)),
  constraint draft_preps_scenarios_check check (private.is_prep_scenarios(scenarios)),
  constraint draft_preps_switch_check check (private.is_prep_switch(switch, scenarios))
);
create index if not exists draft_preps_group_idx on public.draft_preps (group_id, updated_at desc);
create index if not exists draft_preps_event_idx on public.draft_preps (event_id) where event_id is not null;

-- The server stamps who changed it and when (never the client). Cyber L11-2: an event of another group is refused (the
-- foreign key does not go through RLS). The check runs as the caller, so an event they cannot read is « not found ».
create or replace function private.draft_preps_stamp()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.group_id := old.group_id;
    new.legacy_draft_id := old.legacy_draft_id;
  elsif (select auth.uid()) is not null then
    new.created_at := now();
  end if;
  if new.event_id is not null and (tg_op = 'INSERT' or new.event_id is distinct from old.event_id)
     and not exists (select 1 from public.calendar_events e where e.id = new.event_id and e.group_id = new.group_id) then
    raise exception 'PREP_BAD_EVENT' using errcode = '23503';
  end if;
  new.updated_at := now();
  if (select auth.uid()) is not null then new.updated_by := (select auth.uid()); end if;
  return new;
end
$$;
revoke all on function private.draft_preps_stamp() from public, anon, authenticated;
drop trigger if exists draft_preps_stamp on public.draft_preps;
create trigger draft_preps_stamp before insert or update on public.draft_preps
  for each row execute function private.draft_preps_stamp();

alter table public.draft_preps enable row level security;
drop policy if exists draft_preps_read on public.draft_preps;
drop policy if exists draft_preps_insert_staff on public.draft_preps;
drop policy if exists draft_preps_update_staff on public.draft_preps;
drop policy if exists draft_preps_delete_staff on public.draft_preps;
create policy draft_preps_read on public.draft_preps for select to authenticated
  using (private.group_role(group_id) is not null);
create policy draft_preps_insert_staff on public.draft_preps for insert to authenticated
  with check (private.is_group_staff(group_id));
create policy draft_preps_update_staff on public.draft_preps for update to authenticated
  using (private.is_group_staff(group_id)) with check (private.is_group_staff(group_id));
create policy draft_preps_delete_staff on public.draft_preps for delete to authenticated
  using (private.is_group_staff(group_id));
revoke all on public.draft_preps from anon;
-- Cyber L11-1: the client writes only these columns (never legacy_draft_id, created_at, updated_at or updated_by).
revoke insert, update on public.draft_preps from authenticated;
grant insert (group_id, name, note, position, opponent_key, opponent_name, event_id, active, threats, scenarios, switch) on public.draft_preps to authenticated;
grant update (name, note, position, opponent_key, opponent_name, event_id, active, threats, scenarios, switch) on public.draft_preps to authenticated;
-- Cyber L11-3: same convention as L7-1.
revoke truncate, references, trigger on public.draft_preps from authenticated;

-- 3. draft_prep_suggestions ------------------------------------------------------------------------------------------------

create table if not exists public.draft_prep_suggestions (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  prep_id     uuid not null references public.draft_preps (id) on delete cascade,
  kind        text not null check (kind in ('pick', 'scenario', 'threat')),
  payload     jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 8192),
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index if not exists draft_prep_suggestions_prep_idx on public.draft_prep_suggestions (prep_id);
create index if not exists draft_prep_suggestions_author_idx on public.draft_prep_suggestions (group_id, created_by);

-- The payload of a suggestion, checked against the preparation it targets.
--   pick      {scenario_id, step 0..19, champion}             a plan in simulation, the step is ours or theirs
--             {scenario_id, list, index 0..4, champion}       a plan in free draft, list = our_picks, their_picks, our_bans, their_bans
--   scenario  {scenario: <a whole plan>}                      its id must not be taken in the preparation
--   threat    {champion, role?, priority, note?}              not already in the row
create or replace function private.is_prep_suggestion(p_kind text, p jsonb, p_prep public.draft_preps)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_scen jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' then return false; end if;
  if p_kind = 'threat' then
    return private.is_prep_threat(p)
      and not exists (select 1 from jsonb_array_elements(p_prep.threats) t where t ->> 'champion' = p ->> 'champion');
  elsif p_kind = 'scenario' then
    if exists (select 1 from jsonb_object_keys(p) k where k <> 'scenario') then return false; end if;
    return private.is_prep_scenario(p -> 'scenario')
      and not exists (select 1 from jsonb_array_elements(p_prep.scenarios) s where s ->> 'id' = p #>> '{scenario,id}');
  elsif p_kind = 'pick' then
    if not private.is_prep_champion(p -> 'champion') or jsonb_typeof(p -> 'scenario_id') is distinct from 'string' then return false; end if;
    select s into v_scen from jsonb_array_elements(p_prep.scenarios) s where s ->> 'id' = p ->> 'scenario_id';
    if v_scen is null then return false; end if;
    if v_scen ->> 'mode' = 'simulation' then
      return not exists (select 1 from jsonb_object_keys(p) k where k not in ('scenario_id', 'step', 'champion'))
        and jsonb_typeof(p -> 'step') = 'number' and (p ->> 'step') ~ '^([0-9]|1[0-9])$';
    end if;
    return not exists (select 1 from jsonb_object_keys(p) k where k not in ('scenario_id', 'list', 'index', 'champion'))
      and (p ->> 'list') in ('our_picks', 'their_picks', 'our_bans', 'their_bans')
      and jsonb_typeof(p -> 'index') = 'number' and (p ->> 'index') in ('0', '1', '2', '3', '4');
  end if;
  return false;
end
$$;
revoke all on function private.is_prep_suggestion(text, jsonb, public.draft_preps) from public, anon;
grant execute on function private.is_prep_suggestion(text, jsonb, public.draft_preps) to authenticated;

-- Guard: the group is the preparation's, the payload fits it, 10 open suggestions per player and per group (like group_caps,
-- counted under a lock). Runs as the caller: a preparation they cannot read (another group) is « not found ».
create or replace function private.draft_prep_suggestions_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_prep public.draft_preps;
begin
  select * into v_prep from public.draft_preps where id = new.prep_id;
  if v_prep.id is null then raise exception 'PREP_NOT_FOUND' using errcode = '23503'; end if;
  if new.group_id is distinct from v_prep.group_id then raise exception 'PREP_WRONG_GROUP' using errcode = '42501'; end if;
  if not private.is_prep_suggestion(new.kind, new.payload, v_prep) then raise exception 'PREP_BAD_SUGGESTION' using errcode = '22023'; end if;
  new.created_at := now();
  perform pg_advisory_xact_lock(hashtextextended('draft_prep_suggestions:' || new.group_id::text || ':' || new.created_by::text, 0));
  if (select count(*) from public.draft_prep_suggestions where group_id = new.group_id and created_by = new.created_by) >= 10 then
    raise exception 'PREP_SUGGESTION_LIMIT' using errcode = '54000';
  end if;
  return new;
end
$$;
revoke all on function private.draft_prep_suggestions_guard() from public, anon, authenticated;
drop trigger if exists draft_prep_suggestions_guard on public.draft_prep_suggestions;
create trigger draft_prep_suggestions_guard before insert on public.draft_prep_suggestions
  for each row execute function private.draft_prep_suggestions_guard();

alter table public.draft_prep_suggestions enable row level security;
drop policy if exists draft_prep_suggestions_read on public.draft_prep_suggestions;
drop policy if exists draft_prep_suggestions_insert on public.draft_prep_suggestions;
drop policy if exists draft_prep_suggestions_delete on public.draft_prep_suggestions;
create policy draft_prep_suggestions_read on public.draft_prep_suggestions for select to authenticated
  using (private.group_role(group_id) is not null);
create policy draft_prep_suggestions_insert on public.draft_prep_suggestions for insert to authenticated
  with check (created_by = (select auth.uid()) and private.group_role(group_id) is not null);
create policy draft_prep_suggestions_delete on public.draft_prep_suggestions for delete to authenticated
  using (created_by = (select auth.uid()) or private.is_group_staff(group_id));
-- No update: to change a proposal, its author removes it and proposes again.
revoke all on public.draft_prep_suggestions from anon;
revoke update on public.draft_prep_suggestions from authenticated;
revoke truncate, references, trigger on public.draft_prep_suggestions from authenticated;

-- 4. keep_prep_suggestion ------------------------------------------------------------------------------------------------

create or replace function public.keep_prep_suggestion(p_id uuid)
returns public.draft_preps
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s public.draft_prep_suggestions;
  v_prep public.draft_preps;
  v_scens jsonb;
  v_idx int;
  v_scen jsonb;
  v_list jsonb;
  v_i int;
begin
  select * into s from public.draft_prep_suggestions where id = p_id;
  if s.id is null then raise exception 'PREP_SUGGESTION_NOT_FOUND' using errcode = 'P0002'; end if;
  if not private.is_group_staff(s.group_id) then raise exception 'PREP_FORBIDDEN' using errcode = '42501'; end if;
  select * into v_prep from public.draft_preps where id = s.prep_id;
  if v_prep.id is null then raise exception 'PREP_NOT_FOUND' using errcode = 'P0002'; end if;

  v_scens := v_prep.scenarios;
  if s.kind = 'threat' then
    v_prep.threats := v_prep.threats || jsonb_build_array(s.payload);
  elsif s.kind = 'scenario' then
    v_scens := v_scens || jsonb_build_array(s.payload -> 'scenario');
  else
    select (o - 1)::int into v_idx from jsonb_array_elements(v_scens) with ordinality x(value, o) where x.value ->> 'id' = s.payload ->> 'scenario_id';
    if v_idx is null then raise exception 'PREP_BAD_SUGGESTION' using errcode = '22023'; end if;
    v_scen := v_scens -> v_idx;
    if v_scen ->> 'mode' = 'simulation' then
      v_scen := jsonb_set(v_scen, array['actions', s.payload ->> 'step', 'champion'], s.payload -> 'champion');
    else
      v_list := coalesce(v_scen -> (s.payload ->> 'list'), '[]'::jsonb);
      v_i := (s.payload ->> 'index')::int;
      while jsonb_array_length(v_list) <= v_i loop v_list := v_list || 'null'::jsonb; end loop;
      v_list := jsonb_set(v_list, array[v_i::text],
        case when s.payload ->> 'list' in ('our_picks', 'their_picks')
             then jsonb_build_object('champion', s.payload -> 'champion') else s.payload -> 'champion' end);
      v_scen := jsonb_set(v_scen, array[s.payload ->> 'list'], v_list);
    end if;
    v_scens := jsonb_set(v_scens, array[v_idx::text], v_scen);
  end if;

  -- The checks of draft_preps (validators, staff RLS) decide: a duplicate or a 9th plan is refused here.
  update public.draft_preps set threats = v_prep.threats, scenarios = v_scens where id = v_prep.id returning * into v_prep;
  if v_prep.id is null then raise exception 'PREP_FORBIDDEN' using errcode = '42501'; end if;
  delete from public.draft_prep_suggestions where id = s.id;
  if not found then raise exception 'PREP_FORBIDDEN' using errcode = '42501'; end if;
  return v_prep;
end
$$;
revoke all on function public.keep_prep_suggestion(uuid) from public, anon;
grant execute on function public.keep_prep_suggestion(uuid) to authenticated;

-- 5. Realtime --------------------------------------------------------------------------------------------------------------

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['draft_preps', 'draft_prep_suggestions'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end
$$;

-- 6. One-time copy of team_drafts (inactive, one free plan each) ------------------------------------------------------------
-- A slot of team_drafts is a champion, an array of options (the first one is kept) or empty. Keys that are not Data Dragon
-- ids and repeats are dropped, so the copy always passes the validators.

with src as (
  select d.*, s.name as scouting_name,
         row_number() over (partition by d.group_id order by d.created_at, d.id) - 1 as pos
  from public.team_drafts d
  left join public.team_scouting s on s.id = d.vs_scouting_id and s.group_id = d.group_id
  where not exists (select 1 from public.draft_preps p where p.legacy_draft_id = d.id)
),
slots as (
  select src.id, l.list, x.o,
         case jsonb_typeof(x.value) when 'string' then x.value #>> '{}' when 'array' then x.value ->> 0 end as champ
  from src
  cross join lateral (values
    ('our_picks', case when src.my_team_side = 'red' then src.red_picks else src.blue_picks end, 1),
    ('our_bans', case when src.my_team_side = 'red' then src.red_bans else src.blue_bans end, 2),
    ('their_picks', case when src.my_team_side = 'red' then src.blue_picks else src.red_picks end, 3),
    ('their_bans', case when src.my_team_side = 'red' then src.blue_bans else src.red_bans end, 4)
  ) as l(list, arr, rank)
  cross join lateral jsonb_array_elements(l.arr) with ordinality x(value, o)
  where x.o <= 5
),
firsts as (
  select id, list, o, champ,
         row_number() over (partition by id, champ order by
           case list when 'our_picks' then 1 when 'our_bans' then 2 when 'their_picks' then 3 else 4 end, o) as seen
  from slots
  where champ ~ '^[A-Za-z0-9]{1,32}$'
),
lists as (
  select src.id, l.list,
         coalesce((select jsonb_agg(
                     case when f.champ is null then 'null'::jsonb
                          when l.list in ('our_picks', 'their_picks') then jsonb_build_object('champion', f.champ)
                          else to_jsonb(f.champ) end order by g.o)
                   from generate_series(1, 5) g(o)
                   left join firsts f on f.id = src.id and f.list = l.list and f.o = g.o and f.seen = 1), '[]'::jsonb) as arr
  from src
  cross join (values ('our_picks'), ('their_picks'), ('our_bans'), ('their_bans')) l(list)
)
insert into public.draft_preps (group_id, name, note, position, opponent_key, opponent_name, active, threats, scenarios, legacy_draft_id, updated_by, created_at)
select src.group_id, src.name, src.notes, src.pos,
       case when src.scouting_name is not null then left(lower(regexp_replace(btrim(src.scouting_name), '\s+', ' ', 'g')), 80) end,
       case when src.scouting_name is not null then left(btrim(src.scouting_name), 80) end,
       false, '[]'::jsonb,
       jsonb_build_array(jsonb_build_object(
         'id', 'legacy', 'name', 'Draft libre', 'side', src.my_team_side, 'mode', 'free',
         'our_picks', (select arr from lists where lists.id = src.id and list = 'our_picks'),
         'their_picks', (select arr from lists where lists.id = src.id and list = 'their_picks'),
         'our_bans', (select arr from lists where lists.id = src.id and list = 'our_bans'),
         'their_bans', (select arr from lists where lists.id = src.id and list = 'their_bans'))),
       src.id, src.created_by, src.created_at
from src;

commit;
