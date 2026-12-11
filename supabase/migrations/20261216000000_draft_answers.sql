-- 16/12/2026 (Drafter Ascend, lot 7: SPEC_DRAFTER_11-12.md, 6.1, 6.2 and 6.4). WRITTEN, NOT APPLIED: Cyber review, then the
-- user's go. Rollback: supabase/rollback/20261216000000_rollback.sql. Test: scripts/test-draft-answers.mjs (PGlite).
-- Additive only: two new tables, their validators, RLS and Realtime. Re-runnable.
--
-- What it adds
--   1. public.draft_answers: the team's answer library, one row per threatening champion and per group (unique group_id,
--      champion). answers = [{champion, kind, note?, synergies:[{champion, note?}]}], kind in counter, ban, neutralize.
--      One row per champion so that two coaches editing two champions never overwrite each other, and Realtime only
--      sends the champion that changed. The threat lists per opponent are NOT here (draft_preps.threats, lot 11).
--   2. public.draft_compositions: the team's compositions, general (opponent_key null) or tied to one opponent.
--      champions = exactly 5 entries, one per lane, [{lane, champion, irreplaceable, kind, links, alternatives:[{champion,
--      kind, links}]}], kind in flex (passe-partout) or situational, links = the checked champions. priority_bans (5 at
--      most) and threats (6 at most) = [{champion, note?}].
--   3. Validators (private, immutable, executable by authenticated because the CHECK runs them as the caller, return the reason of a refusal or null) called by a BEFORE trigger that raises
--      DRAFT_ANSWERS_<REASON> or DRAFT_COMP_<REASON> (errcode 23514), plus a CHECK on the same function as a second lock.
--      Rules of the answers: Data Dragon keys (A-Z a-z 0-9, 32 at most), an answer is never the threat itself, no duplicate
--      in the answers of a threat nor in the synergies of an answer, a synergy is never its own answer, 8 answers and 5
--      synergies per answer at most, notes of 200 characters at most.
--      Rules of the compositions: one entry per lane, 1 to 3 irreplaceables, a champion once in the whole composition
--      (starter or alternative), 4 alternatives per lane at most, an irreplaceable has no alternative and is always flex,
--      a flex pick stores no link and no link targets it, a situational pick has 1 to 8 links (stored on its side or on
--      the other), each link targets a
--      situational champion of the composition on another lane, a pair is stored once (a link counts both ways),
--      5 priority bans and 6 threats at most without duplicates, a name of 1 to 60 characters, notes of 200 at most.
--   4. A cap per group (300 threats, 40 compositions), counted under a lock on the group, else DRAFT_LIBRARY_LIMIT (54000).
--   5. updated_at and updated_by are set by the server, never by the client.
--   6. RLS: every member of the group reads, the staff (owner, coach, analyst) writes. A row never moves to another
--      group, a threat row never changes champion (column grants).
--   7. Both tables join the supabase_realtime publication (postgres_changes, INSERT and UPDATE read by the app).
-- No purge: no personal data (champions and notes of the staff about the game).
-- No semicolon inside a comment.

begin;

-- 1. Validators ---------------------------------------------------------------------

create or replace function private.is_champion_key(p jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select p is not null and jsonb_typeof(p) = 'string' and (p #>> '{}') ~ '^[A-Za-z0-9]{1,32}$'
$$;
revoke all on function private.is_champion_key(jsonb) from public, anon;
grant execute on function private.is_champion_key(jsonb) to authenticated;

-- A note: absent, null, or a string of 200 characters at most.
create or replace function private.is_draft_note(p jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select p is null or jsonb_typeof(p) = 'null' or (jsonb_typeof(p) = 'string' and length(p #>> '{}') <= 200)
$$;
revoke all on function private.is_draft_note(jsonb) from public, anon;
grant execute on function private.is_draft_note(jsonb) to authenticated;

-- [{champion, note?}] of at most n entries, no duplicate champion. Returns the reason of a refusal or null.
create or replace function private.draft_champion_notes_problem(p jsonb, n integer)
returns text language plpgsql immutable set search_path = ''
as $$
declare
  e jsonb;
  seen text[] := '{}';
begin
  if p is null or jsonb_typeof(p) <> 'array' then return 'SHAPE'; end if;
  if jsonb_array_length(p) > n then return 'SIZE'; end if;
  for e in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' or exists (select 1 from jsonb_object_keys(e) k where k not in ('champion', 'note')) then return 'SHAPE'; end if;
    if not private.is_champion_key(e -> 'champion') then return 'CHAMPION'; end if;
    if not private.is_draft_note(e -> 'note') then return 'NOTE'; end if;
    if (e ->> 'champion') = any (seen) then return 'DUPLICATE'; end if;
    seen := seen || (e ->> 'champion');
  end loop;
  return null;
end
$$;
revoke all on function private.draft_champion_notes_problem(jsonb, integer) from public, anon;
grant execute on function private.draft_champion_notes_problem(jsonb, integer) to authenticated;

create or replace function private.draft_answers_problem(p_threat text, p_answers jsonb)
returns text language plpgsql immutable set search_path = ''
as $$
declare
  a jsonb;
  s jsonb;
  seen text[] := '{}';
  seen_syn text[];
begin
  if p_threat is null or p_threat !~ '^[A-Za-z0-9]{1,32}$' then return 'CHAMPION'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' then return 'SHAPE'; end if;
  if jsonb_array_length(p_answers) > 8 then return 'SIZE'; end if;
  for a in select value from jsonb_array_elements(p_answers) loop
    if jsonb_typeof(a) <> 'object' or exists (select 1 from jsonb_object_keys(a) k where k not in ('champion', 'kind', 'note', 'synergies')) then return 'SHAPE'; end if;
    if not private.is_champion_key(a -> 'champion') then return 'CHAMPION'; end if;
    if (a ->> 'champion') = p_threat then return 'SELF'; end if;
    if (a ->> 'champion') = any (seen) then return 'DUPLICATE'; end if;
    seen := seen || (a ->> 'champion');
    if jsonb_typeof(a -> 'kind') is distinct from 'string' or (a ->> 'kind') not in ('counter', 'ban', 'neutralize') then return 'KIND'; end if;
    if not private.is_draft_note(a -> 'note') then return 'NOTE'; end if;
    if not (a ? 'synergies') then continue; end if;
    if jsonb_typeof(a -> 'synergies') <> 'array' then return 'SHAPE'; end if;
    if jsonb_array_length(a -> 'synergies') > 5 then return 'SIZE'; end if;
    seen_syn := '{}';
    for s in select value from jsonb_array_elements(a -> 'synergies') loop
      if jsonb_typeof(s) <> 'object' or exists (select 1 from jsonb_object_keys(s) k where k not in ('champion', 'note')) then return 'SHAPE'; end if;
      if not private.is_champion_key(s -> 'champion') then return 'CHAMPION'; end if;
      if not private.is_draft_note(s -> 'note') then return 'NOTE'; end if;
      if (s ->> 'champion') = (a ->> 'champion') then return 'SELF'; end if;
      if (s ->> 'champion') = any (seen_syn) then return 'DUPLICATE'; end if;
      seen_syn := seen_syn || (s ->> 'champion');
    end loop;
  end loop;
  return null;
end
$$;
revoke all on function private.draft_answers_problem(text, jsonb) from public, anon;
grant execute on function private.draft_answers_problem(text, jsonb) to authenticated;

-- The 5 lanes of a composition. Returns the reason of a refusal or null.
create or replace function private.draft_composition_problem(p jsonb)
returns text language plpgsql immutable set search_path = ''
as $$
declare
  e jsonb;
  alt jsonb;
  l jsonb;
  -- Every pick of the composition: champion, lane, kind, links (starters and alternatives).
  picks jsonb := '[]'::jsonb;
  pk jsonb;
  champs text[] := '{}';
  lanes text[] := '{}';
  irreplaceables int := 0;
  target jsonb;
  link_seen text[];
  degree int;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) <> 5 then return 'LANES'; end if;
  for e in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object'
      or exists (select 1 from jsonb_object_keys(e) k where k not in ('lane', 'champion', 'irreplaceable', 'kind', 'links', 'alternatives')) then
      return 'SHAPE';
    end if;
    if jsonb_typeof(e -> 'lane') is distinct from 'string' or (e ->> 'lane') not in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT') then return 'LANES'; end if;
    if (e ->> 'lane') = any (lanes) then return 'LANES'; end if;
    lanes := lanes || (e ->> 'lane');
    if not private.is_champion_key(e -> 'champion') then return 'CHAMPION'; end if;
    if jsonb_typeof(e -> 'irreplaceable') is distinct from 'boolean' then return 'SHAPE'; end if;
    if jsonb_typeof(e -> 'alternatives') is distinct from 'array' then return 'SHAPE'; end if;
    if jsonb_array_length(e -> 'alternatives') > 4 then return 'SIZE'; end if;
    if (e -> 'irreplaceable')::boolean then
      irreplaceables := irreplaceables + 1;
      if jsonb_array_length(e -> 'alternatives') > 0 then return 'IRREPLACEABLE_ALTERNATIVES'; end if;
      if (e ->> 'kind') is distinct from 'flex' then return 'IRREPLACEABLE_SITUATIONAL'; end if;
    end if;
    picks := picks || jsonb_build_array(jsonb_build_object('champion', e -> 'champion', 'lane', e -> 'lane', 'kind', e -> 'kind', 'links', e -> 'links'));
    for alt in select value from jsonb_array_elements(e -> 'alternatives') loop
      if jsonb_typeof(alt) <> 'object' or exists (select 1 from jsonb_object_keys(alt) k where k not in ('champion', 'kind', 'links')) then return 'SHAPE'; end if;
      if not private.is_champion_key(alt -> 'champion') then return 'CHAMPION'; end if;
      picks := picks || jsonb_build_array(jsonb_build_object('champion', alt -> 'champion', 'lane', e -> 'lane', 'kind', alt -> 'kind', 'links', alt -> 'links'));
    end loop;
  end loop;
  if irreplaceables < 1 or irreplaceables > 3 then return 'IRREPLACEABLES'; end if;

  for pk in select value from jsonb_array_elements(picks) loop
    if (pk ->> 'champion') = any (champs) then return 'DUPLICATE'; end if;
    champs := champs || (pk ->> 'champion');
    if jsonb_typeof(pk -> 'kind') is distinct from 'string' or (pk ->> 'kind') not in ('flex', 'situational') then return 'KIND'; end if;
    if jsonb_typeof(pk -> 'links') is distinct from 'array' then return 'SHAPE'; end if;
  end loop;

  for pk in select value from jsonb_array_elements(picks) loop
    if (pk ->> 'kind') = 'flex' then
      if jsonb_array_length(pk -> 'links') > 0 then return 'FLEX_LINKED'; end if;
      continue;
    end if;
    -- A pair is stored on one side only: the links of a situational pick are its own plus those that target it.
    select count(*) into degree from jsonb_array_elements(picks) x where (x.value -> 'links') @> jsonb_build_array(pk -> 'champion');
    degree := degree + jsonb_array_length(pk -> 'links');
    if degree < 1 then return 'SITUATIONAL_UNLINKED'; end if;
    if degree > 8 then return 'SIZE'; end if;
    link_seen := '{}';
    for l in select value from jsonb_array_elements(pk -> 'links') loop
      if not private.is_champion_key(l) then return 'CHAMPION'; end if;
      if (l #>> '{}') = any (link_seen) then return 'PAIR_TWICE'; end if;
      link_seen := link_seen || (l #>> '{}');
      select x.value into target from jsonb_array_elements(picks) x where x.value ->> 'champion' = (l #>> '{}') limit 1;
      if target is null then return 'LINK_OUTSIDE'; end if;
      if (target ->> 'lane') = (pk ->> 'lane') then return 'LINK_SAME_LANE'; end if;
      if (target ->> 'kind') <> 'situational' then return 'LINK_TO_FLEX'; end if;
      -- A link counts both ways: the pair is stored on one side only.
      if (target -> 'links') @> jsonb_build_array(pk -> 'champion') then return 'PAIR_TWICE'; end if;
    end loop;
  end loop;
  return null;
end
$$;
revoke all on function private.draft_composition_problem(jsonb) from public, anon;
grant execute on function private.draft_composition_problem(jsonb) to authenticated;

-- 2. Tables -------------------------------------------------------------------------

create table if not exists public.draft_answers (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  champion    text not null check (champion ~ '^[A-Za-z0-9]{1,32}$'),
  answers     jsonb not null default '[]'::jsonb check (private.draft_answers_problem(champion, answers) is null),
  note        text check (note is null or length(note) <= 200),
  updated_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (group_id, champion)
);

create table if not exists public.draft_compositions (
  id             uuid primary key default gen_random_uuid(),
  group_id       uuid not null references public.groups (id) on delete cascade,
  opponent_key   text check (opponent_key is null or length(opponent_key) between 1 and 80),
  name           text not null check (length(trim(name)) between 1 and 60),
  note           text check (note is null or length(note) <= 200),
  active         boolean not null default false,
  position       int not null default 0 check (position between 0 and 999),
  champions      jsonb not null check (private.draft_composition_problem(champions) is null),
  priority_bans  jsonb not null default '[]'::jsonb check (private.draft_champion_notes_problem(priority_bans, 5) is null),
  threats        jsonb not null default '[]'::jsonb check (private.draft_champion_notes_problem(threats, 6) is null),
  updated_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists draft_compositions_group_idx on public.draft_compositions (group_id, position);

-- 3. Guards: the precise refusal, the cap, the server's stamps -----------------------------

create or replace function private.draft_answers_guard()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_problem text := private.draft_answers_problem(new.champion, new.answers);
begin
  if v_problem is not null then raise exception 'DRAFT_ANSWERS_%', v_problem using errcode = '23514'; end if;
  if new.note is not null and length(new.note) > 200 then raise exception 'DRAFT_ANSWERS_NOTE' using errcode = '23514'; end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    perform pg_advisory_xact_lock(hashtextextended('draft_answers:' || new.group_id::text, 0));
    if (select count(*) from public.draft_answers where group_id = new.group_id) >= 300 then
      raise exception 'DRAFT_LIBRARY_LIMIT' using errcode = '54000';
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end
$$;
revoke all on function private.draft_answers_guard() from public, anon, authenticated;
drop trigger if exists draft_answers_guard on public.draft_answers;
create trigger draft_answers_guard before insert or update on public.draft_answers
  for each row execute function private.draft_answers_guard();

create or replace function private.draft_compositions_guard()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_problem text := private.draft_composition_problem(new.champions);
begin
  if v_problem is null then v_problem := private.draft_champion_notes_problem(new.priority_bans, 5); end if;
  if v_problem is null then v_problem := private.draft_champion_notes_problem(new.threats, 6); end if;
  if v_problem is null and (new.name is null or length(trim(new.name)) not between 1 and 60) then v_problem := 'NAME'; end if;
  if v_problem is null and new.note is not null and length(new.note) > 200 then v_problem := 'NOTE'; end if;
  if v_problem is not null then raise exception 'DRAFT_COMP_%', v_problem using errcode = '23514'; end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    perform pg_advisory_xact_lock(hashtextextended('draft_compositions:' || new.group_id::text, 0));
    if (select count(*) from public.draft_compositions where group_id = new.group_id) >= 40 then
      raise exception 'DRAFT_LIBRARY_LIMIT' using errcode = '54000';
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end
$$;
revoke all on function private.draft_compositions_guard() from public, anon, authenticated;
drop trigger if exists draft_compositions_guard on public.draft_compositions;
create trigger draft_compositions_guard before insert or update on public.draft_compositions
  for each row execute function private.draft_compositions_guard();

-- 4. RLS: members read, staff write -----------------------------------------------------

alter table public.draft_answers enable row level security;
drop policy if exists "draft_answers_read" on public.draft_answers;
create policy "draft_answers_read" on public.draft_answers for select to authenticated
  using (private.group_role(group_id) is not null);
drop policy if exists "draft_answers_insert_staff" on public.draft_answers;
create policy "draft_answers_insert_staff" on public.draft_answers for insert to authenticated
  with check (private.is_group_staff(group_id));
drop policy if exists "draft_answers_update_staff" on public.draft_answers;
create policy "draft_answers_update_staff" on public.draft_answers for update to authenticated
  using (private.is_group_staff(group_id)) with check (private.is_group_staff(group_id));
drop policy if exists "draft_answers_delete_staff" on public.draft_answers;
create policy "draft_answers_delete_staff" on public.draft_answers for delete to authenticated
  using (private.is_group_staff(group_id));
revoke all on public.draft_answers from anon;
revoke insert, update on public.draft_answers from authenticated;
grant insert (group_id, champion, answers, note) on public.draft_answers to authenticated;
grant update (answers, note) on public.draft_answers to authenticated;

alter table public.draft_compositions enable row level security;
drop policy if exists "draft_compositions_read" on public.draft_compositions;
create policy "draft_compositions_read" on public.draft_compositions for select to authenticated
  using (private.group_role(group_id) is not null);
drop policy if exists "draft_compositions_insert_staff" on public.draft_compositions;
create policy "draft_compositions_insert_staff" on public.draft_compositions for insert to authenticated
  with check (private.is_group_staff(group_id));
drop policy if exists "draft_compositions_update_staff" on public.draft_compositions;
create policy "draft_compositions_update_staff" on public.draft_compositions for update to authenticated
  using (private.is_group_staff(group_id)) with check (private.is_group_staff(group_id));
drop policy if exists "draft_compositions_delete_staff" on public.draft_compositions;
create policy "draft_compositions_delete_staff" on public.draft_compositions for delete to authenticated
  using (private.is_group_staff(group_id));
revoke all on public.draft_compositions from anon;
revoke insert, update on public.draft_compositions from authenticated;
grant insert (group_id, opponent_key, name, note, active, position, champions, priority_bans, threats) on public.draft_compositions to authenticated;
grant update (opponent_key, name, note, active, position, champions, priority_bans, threats) on public.draft_compositions to authenticated;

-- Cyber L7-1: TRUNCATE ignores RLS (project convention, 29/11, 30/11, 06/12).
revoke truncate, references, trigger on public.draft_answers, public.draft_compositions from authenticated;

-- 5. Realtime -------------------------------------------------------------------------

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['draft_answers', 'draft_compositions'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

commit;
