-- Team-play evaluation: the group's own grid (shared by Essais and Joueurs) and the evaluations of the roster's players
-- (user request 12/12, DECISIONS.md; design docs/notes/eval-joueurs/). Additive: no existing table changes.
--
-- The grids are about TEAM play. Mistake tags, reviews, personal reviews and fundamentals stay the individual bases.
--
--   1. team_eval_families, team_eval_criteria: the grid of a group, edited by the staff (add, rename, reorder,
--      archive). No row for a group = the built-in default grid (src/lib/tryoutsGrid.ts); « Personnaliser » copies it
--      here with the same keys. Keys never change; a criterion is ARCHIVED, never deleted, so old scores keep a label.
--      Every member reads the grid (a player needs the labels of their visible evaluations). Only the owner and the
--      head coach edit it (user decision 12/12).
--   2. player_eval_rounds: one staff member's evaluation of one player at a date, visible to that player or not.
--      player_eval_scores: its scores, 1 to 5 per criterion key, with an optional note.
--      The staff (owner, coach, manager, analyst) reads everything; the trials' managers (owner, manager, head and
--      assistant coach) write; only the author edits their own scores. The player never reads the tables: they get
--      their own rounds marked visible, while they are in the group, through public.my_team_evaluations(), which
--      leaves the author out (user decision 12/12: signed « le staff »).
--   3. Guards: caps, stable keys, the player must be a member of the group, the author is the caller.
--   4. Realtime on the four tables (postgres_changes, under their RLS).
-- Rollback: supabase/rollback/20261220100000_rollback.sql. Test: node scripts/test-team-eval.mjs <pglite folder>.

-- 0. Lane labels validator (used by a table check) ---------------------------------------------------------------------

create or replace function private.is_eval_lane_labels(p jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
     and not exists (
       select 1 from jsonb_each(p) e
       where e.key not in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT')
          or jsonb_typeof(e.value) <> 'string'
          or length(btrim(e.value #>> '{}')) not between 1 and 80)
$$;
revoke all on function private.is_eval_lane_labels(jsonb) from public, anon;
grant execute on function private.is_eval_lane_labels(jsonb) to authenticated;

-- 1. The group's grid ---------------------------------------------------------------------------------------------------

create table if not exists public.team_eval_families (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  -- Stable key: 'technical', 'tactical', 'mental', 'communication' for the default ones, 'f_<6+ chars>' for new ones.
  key         text not null check (key ~ '^[a-z][a-z0-9_]{1,31}$'),
  label       text not null check (length(btrim(label)) between 1 and 40),
  position    int not null default 0 check (position between 0 and 999),
  archived_at timestamptz,
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (group_id, key)
);

create table if not exists public.team_eval_criteria (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  family_key  text not null,
  -- Stable key, '<family>.<slug>' ('technical.mechanics'…): what trial_evaluations.criterion and player_eval_scores
  -- store. Never changes, even when the criterion moves to another family.
  key         text not null check (key ~ '^[a-z][a-z0-9_]{1,31}\.[a-z0-9_]{1,32}$'),
  -- The label shown for every lane, unless lane_labels has one for the lane.
  label       text not null check (length(btrim(label)) between 1 and 80),
  -- { "TOP": "...", "JUNGLE": "..." }: a label per lane (the default grid has them).
  lane_labels jsonb check (lane_labels is null or private.is_eval_lane_labels(lane_labels)),
  -- The lanes it applies to; null = every lane.
  lanes       text[] check (lanes is null or (cardinality(lanes) between 1 and 5 and lanes <@ array['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])),
  position    int not null default 0 check (position between 0 and 999),
  archived_at timestamptz,
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (group_id, key),
  foreign key (group_id, family_key) references public.team_eval_families (group_id, key) on update cascade
);
create index if not exists team_eval_criteria_family_idx on public.team_eval_criteria (group_id, family_key);

-- 2. Evaluations of the roster's players ---------------------------------------------------------------------------------

create table if not exists public.player_eval_rounds (
  id                uuid primary key default gen_random_uuid(),
  group_id          uuid not null references public.groups (id) on delete cascade,
  player_id         uuid not null references auth.users (id) on delete cascade,
  -- The lane the grid was read for (lane labels, lane-only criteria).
  lane              text check (lane is null or lane in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT')),
  visible_to_player boolean not null default false,
  note              text check (note is null or length(note) <= 1000),
  created_by        uuid references auth.users (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists player_eval_rounds_player_idx on public.player_eval_rounds (group_id, player_id, created_at desc);
create index if not exists player_eval_rounds_created_by_idx on public.player_eval_rounds (created_by);
create index if not exists player_eval_rounds_player_fk_idx on public.player_eval_rounds (player_id);

create table if not exists public.player_eval_scores (
  round_id  uuid not null references public.player_eval_rounds (id) on delete cascade,
  criterion text not null check (criterion ~ '^[a-z][a-z0-9_]{1,31}\.[a-z0-9_]{1,32}$'),
  score     int not null check (score between 1 and 5),
  note      text check (note is null or length(note) <= 500),
  primary key (round_id, criterion)
);

-- 3. Guards -----------------------------------------------------------------------------------------------


-- Grid rows: the key and the group never change; caps of 12 families and 60 criteria per group (archived included).
create or replace function private.team_eval_grid_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.group_id <> old.group_id or new.key <> old.key or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
      raise exception 'IMMUTABLE' using errcode = '22023';
    end if;
    new.updated_at := now();
    return new;
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  new.updated_at := now();
  -- Cyber TE-3: one insert at a time per group, so two concurrent inserts cannot both pass the cap.
  perform pg_advisory_xact_lock(hashtext('team_eval_grid:' || new.group_id::text));
  if tg_table_name = 'team_eval_families' then
    if (select count(*) from public.team_eval_families where group_id = new.group_id) >= 12 then
      raise exception 'LIMIT' using errcode = '22023';
    end if;
  else
    if (select count(*) from public.team_eval_criteria where group_id = new.group_id) >= 60 then
      raise exception 'LIMIT' using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;
revoke all on function private.team_eval_grid_guard() from public, anon, authenticated;

drop trigger if exists team_eval_families_guard on public.team_eval_families;
create trigger team_eval_families_guard before insert or update on public.team_eval_families
  for each row execute function private.team_eval_grid_guard();
drop trigger if exists team_eval_criteria_guard on public.team_eval_criteria;
create trigger team_eval_criteria_guard before insert or update on public.team_eval_criteria
  for each row execute function private.team_eval_grid_guard();

-- Rounds: the author is the caller, the player is a member of the group, and only visibility, lane and note change.
-- Another roster manager than the author changes the visibility only (Cyber, 12/12). Cap: 2 000 rounds per group.
create or replace function private.player_eval_rounds_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.group_id <> old.group_id or new.player_id <> old.player_id or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
      raise exception 'IMMUTABLE' using errcode = '22023';
    end if;
    if auth.uid() is not null and old.created_by is distinct from auth.uid()
       and (new.note is distinct from old.note or new.lane is distinct from old.lane) then
      raise exception 'AUTHOR_ONLY' using errcode = '42501';
    end if;
    new.updated_at := now();
    return new;
  end if;
  -- Cyber TE-2: refuse a caller without the right BEFORE any lookup, so the membership check leaks nothing.
  if auth.uid() is not null and not private.can_manage_trials(new.group_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  new.updated_at := now();
  if not exists (select 1 from public.group_members where group_id = new.group_id and user_id = new.player_id) then
    raise exception 'NOT_A_MEMBER' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('player_eval_rounds:' || new.group_id::text));
  if (select count(*) from public.player_eval_rounds where group_id = new.group_id) >= 2000 then
    raise exception 'LIMIT' using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function private.player_eval_rounds_guard() from public, anon, authenticated;
drop trigger if exists player_eval_rounds_guard on public.player_eval_rounds;
create trigger player_eval_rounds_guard before insert or update on public.player_eval_rounds
  for each row execute function private.player_eval_rounds_guard();

-- Scores: at most 80 per round (Cyber TE-3), one insert at a time per round.
create or replace function private.player_eval_scores_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('player_eval_scores:' || new.round_id::text));
  if (select count(*) from public.player_eval_scores where round_id = new.round_id) >= 80 then
    raise exception 'LIMIT' using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function private.player_eval_scores_guard() from public, anon, authenticated;
drop trigger if exists player_eval_scores_guard on public.player_eval_scores;
create trigger player_eval_scores_guard before insert on public.player_eval_scores
  for each row execute function private.player_eval_scores_guard();

-- Can the caller read this round? The staff of the group only (the player goes through my_team_evaluations).
create or replace function private.can_read_eval_round(p_round uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.player_eval_rounds r
    where r.id = p_round and private.can_read_trials(r.group_id, p_user))
$$;
revoke all on function private.can_read_eval_round(uuid, uuid) from public, anon;
grant execute on function private.can_read_eval_round(uuid, uuid) to authenticated;

-- Can the caller write the scores of this round? Its author, while they still manage the trials of the group.
create or replace function private.can_write_eval_round(p_round uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.player_eval_rounds r
    where r.id = p_round and r.created_by = p_user and private.can_manage_trials(r.group_id, p_user))
$$;
revoke all on function private.can_write_eval_round(uuid, uuid) from public, anon;
grant execute on function private.can_write_eval_round(uuid, uuid) to authenticated;

-- Who edits the group's grid: the owner and the head coach (user decision 12/12).
create or replace function private.can_edit_team_grid(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_group_role(p_group, array['owner'], p_user) or private.is_head_coach(p_group, p_user) $$;
revoke all on function private.can_edit_team_grid(uuid, uuid) from public, anon;
grant execute on function private.can_edit_team_grid(uuid, uuid) to authenticated;

-- The player's own visible evaluations, without their author (user decision 12/12): one row per score (criterion
-- null for a round without any score).
create or replace function public.my_team_evaluations(p_group uuid)
returns table (round_id uuid, evaluated_at timestamptz, lane text, round_note text, criterion text, score int, score_note text)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.created_at, r.lane, r.note, s.criterion, s.score, s.note
  from public.player_eval_rounds r
  -- Cyber recheck 12/12: left join, so a visible round with only its note still reaches the player.
  left join public.player_eval_scores s on s.round_id = r.id
  where r.group_id = p_group
    and r.player_id = (select auth.uid())
    and r.visible_to_player
    and exists (select 1 from public.group_members m where m.group_id = r.group_id and m.user_id = (select auth.uid()))
  order by r.created_at desc, s.criterion
$$;
revoke all on function public.my_team_evaluations(uuid) from public, anon;
grant execute on function public.my_team_evaluations(uuid) to authenticated;

-- 4. RLS ------------------------------------------------------------------------------------------------------------------

alter table public.team_eval_families enable row level security;
alter table public.team_eval_criteria enable row level security;
alter table public.player_eval_rounds enable row level security;
alter table public.player_eval_scores enable row level security;

-- The grid: every member reads it; the owner and the head coach write it; nobody deletes (archive instead).
drop policy if exists "team_eval_families_read" on public.team_eval_families;
create policy "team_eval_families_read" on public.team_eval_families for select to authenticated
  using (private.group_role(group_id) is not null);
drop policy if exists "team_eval_families_insert" on public.team_eval_families;
create policy "team_eval_families_insert" on public.team_eval_families for insert to authenticated
  with check (private.can_edit_team_grid(group_id));
drop policy if exists "team_eval_families_update" on public.team_eval_families;
create policy "team_eval_families_update" on public.team_eval_families for update to authenticated
  using (private.can_edit_team_grid(group_id)) with check (private.can_edit_team_grid(group_id));

drop policy if exists "team_eval_criteria_read" on public.team_eval_criteria;
create policy "team_eval_criteria_read" on public.team_eval_criteria for select to authenticated
  using (private.group_role(group_id) is not null);
drop policy if exists "team_eval_criteria_insert" on public.team_eval_criteria;
create policy "team_eval_criteria_insert" on public.team_eval_criteria for insert to authenticated
  with check (private.can_edit_team_grid(group_id));
drop policy if exists "team_eval_criteria_update" on public.team_eval_criteria;
create policy "team_eval_criteria_update" on public.team_eval_criteria for update to authenticated
  using (private.can_edit_team_grid(group_id)) with check (private.can_edit_team_grid(group_id));

-- Rounds: the staff reads all (the player: my_team_evaluations); the trials' managers create; the author or the roster's
-- managers change the visibility (only the author changes note and lane, see the guard); the same delete.
drop policy if exists "player_eval_rounds_read" on public.player_eval_rounds;
create policy "player_eval_rounds_read" on public.player_eval_rounds for select to authenticated
  using (private.can_read_trials(group_id));
drop policy if exists "player_eval_rounds_insert" on public.player_eval_rounds;
create policy "player_eval_rounds_insert" on public.player_eval_rounds for insert to authenticated
  with check (private.can_manage_trials(group_id));
drop policy if exists "player_eval_rounds_update" on public.player_eval_rounds;
create policy "player_eval_rounds_update" on public.player_eval_rounds for update to authenticated
  using (private.can_manage_trials(group_id) and (created_by = (select auth.uid()) or private.can_manage_roster(group_id)))
  with check (private.can_manage_trials(group_id));
drop policy if exists "player_eval_rounds_delete" on public.player_eval_rounds;
create policy "player_eval_rounds_delete" on public.player_eval_rounds for delete to authenticated
  using (private.can_manage_trials(group_id) and (created_by = (select auth.uid()) or private.can_manage_roster(group_id)));

drop policy if exists "player_eval_scores_read" on public.player_eval_scores;
create policy "player_eval_scores_read" on public.player_eval_scores for select to authenticated
  using (private.can_read_eval_round(round_id));
drop policy if exists "player_eval_scores_insert" on public.player_eval_scores;
create policy "player_eval_scores_insert" on public.player_eval_scores for insert to authenticated
  with check (private.can_write_eval_round(round_id));
drop policy if exists "player_eval_scores_update" on public.player_eval_scores;
create policy "player_eval_scores_update" on public.player_eval_scores for update to authenticated
  using (private.can_write_eval_round(round_id)) with check (private.can_write_eval_round(round_id));
drop policy if exists "player_eval_scores_delete" on public.player_eval_scores;
create policy "player_eval_scores_delete" on public.player_eval_scores for delete to authenticated
  using (private.can_write_eval_round(round_id));

revoke all on public.team_eval_families, public.team_eval_criteria, public.player_eval_rounds, public.player_eval_scores from anon;
grant select, insert, update on public.team_eval_families, public.team_eval_criteria to authenticated;
grant select, insert, update, delete on public.player_eval_rounds, public.player_eval_scores to authenticated;
-- Cyber TE-1: Supabase's default privileges give TRUNCATE (which ignores RLS), REFERENCES and TRIGGER: take them back.
revoke truncate, references, trigger on public.team_eval_families, public.team_eval_criteria, public.player_eval_rounds, public.player_eval_scores from authenticated;

-- 5. Realtime ------------------------------------------------------------------------------------------------------------

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['team_eval_families', 'team_eval_criteria', 'player_eval_rounds', 'player_eval_scores'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end
$$;

-- 6. DevAdmin « essai à blanc » (Cyber SL-2) -----------------------------------------------------------------------------
-- The statement guard of 20261211100100 on every public table, the four new ones included (re-runnable).
select private.devadmin_guard_all();
