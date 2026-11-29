-- Tryouts, guest players, starters and subs (user's request of 29/11/2026, docs/DECISIONS.md "Tryouts",
-- contract docs/contracts/tryouts.md). NOT APPLIED: Cyber review then the user's go first.
-- Rollback: supabase/rollback/20261129200000_rollback.sql.
--
--   1. Guest players (public.group_guest_players): a player of the group WITHOUT an Ascend account, added by the
--      staff from a Riot ID or an op.gg link. They show in the roster and in the team stats. Identity = their Riot
--      puuid, which clients never write: the resolve-guest-puuid Edge Function derives it from the Riot ID through
--      the Riot proxy and writes it with the service role (same rule as group_members.puuid, #38). Changing the
--      Riot ID or the platform clears the puuid until it is resolved again.
--      Writes go through the RPCs below only (no INSERT, UPDATE or DELETE policy, no table grant).
--   2. Merge, confirmed by the staff only (Cyber B1, 29/11). group_members.puuid_status 'verified' only proves that
--      the Riot ID a member DECLARED exists, never that the account is theirs (no Riot Sign-On before the
--      production key, #38). So nothing merges on its own: when a member's verified puuid equals a guest's one,
--      the guest only gets a merge PROPOSAL (merge_candidate_user_id, a hint for the staff's screen). The owner, a
--      coach or a manager confirms it (confirm_guest_merge), which checks again that the member is in the group
--      and holds that verified puuid. Then the guest row is marked merged (kept, so nothing is lost), the member
--      takes the guest's lineup when they have none, and the guest's trial file gets their account. A merge done
--      by mistake is undone by the staff (undo_guest_merge), which puts all three back.
--   3. Games found with the team (public.group_guest_games): a flex or scrim game where a guest played on the same
--      side as players of the group. Found by the desktop in the matches it already has (no extra Riot call), and
--      written by the staff only (record_guest_games), so a player cannot add games to a tryout.
--   4. Starters and subs: group_members.lineup and group_guest_players.lineup ('starter', 'sub' or null), set by
--      the owner, coaches and managers only (set_member_lineup, update_group_guest).
--   5. Trials: status 'invited' added (invited, trialing, kept, rejected), the candidate can point at a guest of the
--      same group (guest_id, one trial file per guest), decided_at is set when the status becomes kept or rejected.
--      Rights change: read by owner, coach, manager and analyst, written by owner, coach and manager only.
--      Before: is_group_staff (owner, coach, analyst) read and wrote, the manager saw nothing.
--   6. The players shown in the team stats, per user (public.team_stats_selection): each user's own choice,
--      only readable and writable by that user, for a group they belong to.
--
-- Shared tables for Realtime (to add to the supabase_realtime publication in the next Realtime migration, not here):
-- group_guest_players and group_guest_games. trial_candidates and group_members are published already.
-- Re-runnable: if not exists, create or replace, drop ... if exists. No semicolon inside a comment.

-- 0. Rights helpers -------------------------------------------------------------------------------------------------

-- Who edits the roster, the guests, the lineup and the trials: owner, coach, manager (main or extra staff role).
create or replace function private.can_manage_roster(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_group_role(p_group, array['owner', 'coach', 'manager'], p_user) $$;
revoke all on function private.can_manage_roster(uuid, uuid) from public, anon;
grant execute on function private.can_manage_roster(uuid, uuid) to authenticated;

-- Who reads the trials: the same people plus the analyst.
create or replace function private.can_read_trials(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_group_role(p_group, array['owner', 'coach', 'manager', 'analyst'], p_user) $$;
revoke all on function private.can_read_trials(uuid, uuid) from public, anon;
grant execute on function private.can_read_trials(uuid, uuid) to authenticated;

-- 1. Guest players --------------------------------------------------------------------------------------------------

create table if not exists public.group_guest_players (
  id             uuid primary key default gen_random_uuid(),
  group_id       uuid not null references public.groups (id) on delete cascade,
  display_name   text not null check (length(btrim(display_name)) between 1 and 64),
  game_name      text not null check (length(btrim(game_name)) between 1 and 64),
  tag_line       text not null check (length(btrim(tag_line)) between 1 and 16),
  platform       text not null check (platform in ('BR1', 'EUN1', 'EUW1', 'JP1', 'KR', 'LA1', 'LA2', 'NA1', 'OC1', 'PH2', 'RU', 'SG2', 'TH2', 'TR1', 'TW2', 'VN2')),
  -- Written by resolve-guest-puuid only (service role).
  puuid          text check (puuid is null or puuid ~ '^[A-Za-z0-9_-]{20,100}$'),
  puuid_status   text check (puuid_status is null or puuid_status in ('verified', 'not_found', 'conflict')),
  source         text not null default 'riot_id' check (source in ('riot_id', 'opgg')),
  lane           text check (lane is null or lane in ('TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT')),
  lineup         text check (lineup is null or lineup in ('starter', 'sub')),
  -- A merge PROPOSAL (section 3): a member whose verified puuid equals this guest's one. A hint, never a proof.
  merge_candidate_user_id uuid references auth.users (id) on delete set null,
  -- Set by confirm_guest_merge only: the member this guest became. A merged guest leaves the roster.
  merged_user_id uuid references auth.users (id) on delete set null,
  merged_at      timestamptz,
  merged_by      uuid references auth.users (id) on delete set null,
  -- What the merge changed, so undo_guest_merge can put it back.
  merge_took_lineup boolean not null default false,
  merge_took_trial  boolean not null default false,
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, group_id)
);
create index if not exists group_guest_players_group_idx on public.group_guest_players (group_id);
create index if not exists group_guest_players_merged_user_fk_idx on public.group_guest_players (merged_user_id);
create index if not exists group_guest_players_created_by_fk_idx on public.group_guest_players (created_by);
create index if not exists group_guest_players_merge_candidate_fk_idx on public.group_guest_players (merge_candidate_user_id);
create index if not exists group_guest_players_merged_by_fk_idx on public.group_guest_players (merged_by);
-- One guest per Riot account in a group (merged ones included: a merged guest keeps its puuid).
create unique index if not exists group_guest_players_group_puuid_uniq
  on public.group_guest_players (group_id, puuid) where puuid is not null;
-- One guest per Riot ID in a group (case ignored).
create unique index if not exists group_guest_players_group_riot_id_uniq
  on public.group_guest_players (group_id, lower(btrim(game_name)), lower(btrim(tag_line)));

alter table public.group_guest_players enable row level security;
revoke all on public.group_guest_players from anon;
revoke insert, update, delete, truncate on public.group_guest_players from authenticated;
grant select on public.group_guest_players to authenticated;

-- The whole group sees its roster, guests included (Lobby, team stats).
drop policy if exists "group_guest_players_read" on public.group_guest_players;
create policy "group_guest_players_read" on public.group_guest_players for select to authenticated
  using (private.group_role(group_id) is not null);

drop trigger if exists group_guest_players_touch on public.group_guest_players;
create trigger group_guest_players_touch before update on public.group_guest_players
  for each row execute function public.touch_updated_at();

-- 2. Starters and subs of the members -------------------------------------------------------------------------------

alter table public.group_members add column if not exists lineup text;
alter table public.group_members drop constraint if exists group_members_lineup_check;
alter table public.group_members add constraint group_members_lineup_check
  check (lineup is null or lineup in ('starter', 'sub'));
-- Belt and braces: the table only grants update on its profile columns, lineup is set through set_member_lineup.
revoke update (lineup) on public.group_members from anon, authenticated;

-- 3. The merge: a guest who joins Ascend with the same Riot account ---------------------------------------------------
-- Cyber B1 (29/11): no automatic merge. A member's verified puuid is a declared Riot ID that exists, not a proof that
-- the account is theirs. The trigger below only keeps the PROPOSAL up to date. confirm_guest_merge (section 7, staff)
-- does the merge, undo_guest_merge (staff) reverts it.

-- The first version of this migration merged here. Gone, whatever ran before.
drop trigger if exists group_members_merge_guest on public.group_members;
drop function if exists private.group_members_merge_guest();

create or replace function private.group_members_propose_guest_merge()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_old_user uuid;
  v_old_group uuid;
begin
  -- Every UPDATE fires it: the Riot ID trigger of 20261119165409 clears the puuid inside the row, which a column
  -- list (update of puuid) would not see. Nothing to do when the identity did not change.
  if tg_op = 'UPDATE' and new.puuid is not distinct from old.puuid and new.puuid_status is not distinct from old.puuid_status
     and new.user_id = old.user_id and new.group_id = old.group_id then
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    v_old_user := old.user_id;
    v_old_group := old.group_id;
    -- A proposal that no longer holds (puuid changed, unverified, member gone) is withdrawn.
    update public.group_guest_players gp set merge_candidate_user_id = null
    where gp.group_id = v_old_group and gp.merge_candidate_user_id = v_old_user
      and (tg_op = 'DELETE' or new.puuid is null or new.puuid_status is distinct from 'verified' or gp.puuid is distinct from new.puuid);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.puuid is not null and new.puuid_status = 'verified' then
    update public.group_guest_players gp set merge_candidate_user_id = new.user_id
    where gp.group_id = new.group_id and gp.puuid = new.puuid and gp.merged_user_id is null
      and gp.merge_candidate_user_id is distinct from new.user_id;
  end if;
  return null;
end
$$;
revoke all on function private.group_members_propose_guest_merge() from public, anon, authenticated;
drop trigger if exists group_members_propose_guest_merge on public.group_members;
create trigger group_members_propose_guest_merge
  after insert or delete or update on public.group_members
  for each row execute function private.group_members_propose_guest_merge();

-- 4. Games found with the team ----------------------------------------------------------------------------------------

create table if not exists public.group_guest_games (
  guest_id    uuid not null,
  group_id    uuid not null references public.groups (id) on delete cascade,
  match_id    text not null check (match_id ~ '^[A-Z0-9]{2,5}_[0-9]{1,20}$'),
  queue_id    int check (queue_id is null or queue_id between 0 and 5000),
  played_at   timestamptz,
  win         boolean,
  -- Players of the group on the guest's side (the guest not counted).
  teammates   int not null check (teammates between 1 and 4),
  reported_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (guest_id, match_id),
  foreign key (guest_id, group_id) references public.group_guest_players (id, group_id) on delete cascade
);
create index if not exists group_guest_games_group_idx on public.group_guest_games (group_id, played_at desc);
create index if not exists group_guest_games_reported_by_fk_idx on public.group_guest_games (reported_by);

alter table public.group_guest_games enable row level security;
revoke all on public.group_guest_games from anon;
revoke insert, update, delete, truncate on public.group_guest_games from authenticated;
grant select on public.group_guest_games to authenticated;

drop policy if exists "group_guest_games_read" on public.group_guest_games;
create policy "group_guest_games_read" on public.group_guest_games for select to authenticated
  using (private.group_role(group_id) is not null);

-- 5. Trials ---------------------------------------------------------------------------------------------------------

alter table public.trial_candidates drop constraint if exists trial_candidates_status_check;
alter table public.trial_candidates add constraint trial_candidates_status_check
  check (status in ('invited', 'trialing', 'kept', 'rejected'));

alter table public.trial_candidates add column if not exists guest_id uuid;
alter table public.trial_candidates add column if not exists decided_at timestamptz;
alter table public.trial_candidates drop constraint if exists trial_candidates_guest_fk;
-- The guest must belong to the candidate's group. Deleting the guest keeps the trial file (guest_id only cleared).
alter table public.trial_candidates add constraint trial_candidates_guest_fk
  foreign key (guest_id, group_id) references public.group_guest_players (id, group_id) on delete set null (guest_id);
create unique index if not exists trial_candidates_guest_uniq on public.trial_candidates (guest_id) where guest_id is not null;

create or replace function private.trial_candidates_decided_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.status in ('kept', 'rejected') then
    if tg_op = 'INSERT' or old.status is distinct from new.status then
      new.decided_at := now();
    end if;
  else
    new.decided_at := null;
  end if;
  return new;
end
$$;
revoke all on function private.trial_candidates_decided_at() from public, anon, authenticated;
drop trigger if exists trial_candidates_decided_at on public.trial_candidates;
create trigger trial_candidates_decided_at
  before insert or update of status on public.trial_candidates
  for each row execute function private.trial_candidates_decided_at();

-- Read: owner, coach, manager, analyst. Write: owner, coach, manager. One policy per command (no overlap).
drop policy if exists "trial_candidates_staff" on public.trial_candidates;
drop policy if exists "trial_candidates_read" on public.trial_candidates;
drop policy if exists "trial_candidates_insert" on public.trial_candidates;
drop policy if exists "trial_candidates_update" on public.trial_candidates;
drop policy if exists "trial_candidates_delete" on public.trial_candidates;
create policy "trial_candidates_read" on public.trial_candidates for select to authenticated
  using (private.can_read_trials(group_id));
create policy "trial_candidates_insert" on public.trial_candidates for insert to authenticated
  with check (private.can_manage_roster(group_id));
create policy "trial_candidates_update" on public.trial_candidates for update to authenticated
  using (private.can_manage_roster(group_id)) with check (private.can_manage_roster(group_id));
create policy "trial_candidates_delete" on public.trial_candidates for delete to authenticated
  using (private.can_manage_roster(group_id));

drop policy if exists "trial_evaluations_staff" on public.trial_evaluations;
drop policy if exists "trial_evaluations_read" on public.trial_evaluations;
drop policy if exists "trial_evaluations_insert" on public.trial_evaluations;
drop policy if exists "trial_evaluations_update" on public.trial_evaluations;
drop policy if exists "trial_evaluations_delete" on public.trial_evaluations;
create policy "trial_evaluations_read" on public.trial_evaluations for select to authenticated
  using (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_read_trials(c.group_id)));
create policy "trial_evaluations_insert" on public.trial_evaluations for insert to authenticated
  with check (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_roster(c.group_id)));
create policy "trial_evaluations_update" on public.trial_evaluations for update to authenticated
  using (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_roster(c.group_id)))
  with check (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_roster(c.group_id)));
create policy "trial_evaluations_delete" on public.trial_evaluations for delete to authenticated
  using (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.can_manage_roster(c.group_id)));

-- 6. Players shown in the team stats, per user ------------------------------------------------------------------------

create table if not exists public.team_stats_selection (
  group_id    uuid not null references public.groups (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Stats player keys (src/lib/tryoutsLogic.ts statsPlayerKey): a puuid, or 'rid:' and a folded Riot ID.
  player_keys text[] not null default '{}'
    check (cardinality(player_keys) <= 30 and coalesce(length(array_to_string(player_keys, ',')), 0) <= 4000),
  updated_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists team_stats_selection_user_fk_idx on public.team_stats_selection (user_id);

alter table public.team_stats_selection enable row level security;
revoke all on public.team_stats_selection from anon;

drop policy if exists "team_stats_selection_own" on public.team_stats_selection;
create policy "team_stats_selection_own" on public.team_stats_selection for all to authenticated
  using (user_id = (select auth.uid()) and private.group_role(group_id) is not null)
  with check (user_id = (select auth.uid()) and private.group_role(group_id) is not null);

drop trigger if exists team_stats_selection_touch on public.team_stats_selection;
create trigger team_stats_selection_touch before update on public.team_stats_selection
  for each row execute function public.touch_updated_at();

-- 7. RPCs -------------------------------------------------------------------------------------------------------------
-- Errors: FORBIDDEN (42501), NOT_FOUND (P0002), DUPLICATE (23505), LIMIT (P0001), INVALID (22023).

-- Adds a guest. Returns its id. The client then calls resolve-guest-puuid for the puuid.
drop function if exists public.add_group_guest(uuid, text, text, text, text, text, text, text);
create function public.add_group_guest(
  p_group uuid, p_display_name text, p_game_name text, p_tag_line text, p_platform text,
  p_source text default 'riot_id', p_lane text default null, p_lineup text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null or not private.can_manage_roster(p_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- Abuse guard: 30 guests at most per group (merged ones not counted).
  if (select count(*) from public.group_guest_players where group_id = p_group and merged_user_id is null) >= 30 then
    raise exception 'LIMIT' using errcode = 'P0001';
  end if;
  begin
    insert into public.group_guest_players (group_id, display_name, game_name, tag_line, platform, source, lane, lineup, created_by)
    values (
      p_group,
      left(btrim(coalesce(nullif(btrim(p_display_name), ''), p_game_name)), 64),
      btrim(p_game_name), btrim(p_tag_line), upper(btrim(p_platform)),
      coalesce(p_source, 'riot_id'), p_lane, p_lineup, v_uid
    )
    returning id into v_id;
  exception
    when unique_violation then raise exception 'DUPLICATE' using errcode = '23505';
    when check_violation or not_null_violation then raise exception 'INVALID' using errcode = '22023';
  end;
  return v_id;
end;
$$;
revoke all on function public.add_group_guest(uuid, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.add_group_guest(uuid, text, text, text, text, text, text, text) to authenticated;

-- Updates a guest. p_patch keys (all optional): display_name, game_name, tag_line, platform, lane, lineup.
-- A JSON null clears lane or lineup. A new Riot ID or platform clears the puuid until it is resolved again.
drop function if exists public.update_group_guest(uuid, jsonb);
create function public.update_group_guest(p_guest uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.group_guest_players;
  v_game text;
  v_tag text;
  v_platform text;
begin
  select * into v_row from public.group_guest_players where id = p_guest for update;
  if v_row.id is null or private.group_role(v_row.group_id, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_manage_roster(v_row.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  v_game := case when p_patch ? 'game_name' then btrim(p_patch ->> 'game_name') else v_row.game_name end;
  v_tag := case when p_patch ? 'tag_line' then btrim(p_patch ->> 'tag_line') else v_row.tag_line end;
  v_platform := case when p_patch ? 'platform' then upper(btrim(p_patch ->> 'platform')) else v_row.platform end;
  begin
    update public.group_guest_players set
      display_name = case when p_patch ? 'display_name' then left(btrim(p_patch ->> 'display_name'), 64) else display_name end,
      game_name = v_game,
      tag_line = v_tag,
      platform = v_platform,
      lane = case when p_patch ? 'lane' then p_patch ->> 'lane' else lane end,
      lineup = case when p_patch ? 'lineup' then p_patch ->> 'lineup' else lineup end,
      puuid = case when lower(v_game) <> lower(v_row.game_name) or lower(v_tag) <> lower(v_row.tag_line) or v_platform <> v_row.platform then null else puuid end,
      puuid_status = case when lower(v_game) <> lower(v_row.game_name) or lower(v_tag) <> lower(v_row.tag_line) or v_platform <> v_row.platform then null else puuid_status end,
      merge_candidate_user_id = case when lower(v_game) <> lower(v_row.game_name) or lower(v_tag) <> lower(v_row.tag_line) or v_platform <> v_row.platform then null else merge_candidate_user_id end
    where id = p_guest;
  exception
    when unique_violation then raise exception 'DUPLICATE' using errcode = '23505';
    when check_violation or not_null_violation then raise exception 'INVALID' using errcode = '22023';
  end;
end;
$$;
revoke all on function public.update_group_guest(uuid, jsonb) from public, anon;
grant execute on function public.update_group_guest(uuid, jsonb) to authenticated;

-- Removes a guest and the games found for them. Their trial file stays (guest_id cleared).
drop function if exists public.remove_group_guest(uuid);
create function public.remove_group_guest(p_guest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid;
begin
  select group_id into v_group from public.group_guest_players where id = p_guest;
  if v_group is null or private.group_role(v_group, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_manage_roster(v_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  delete from public.group_guest_players where id = p_guest;
end;
$$;
revoke all on function public.remove_group_guest(uuid) from public, anon;
grant execute on function public.remove_group_guest(uuid) to authenticated;

-- Starter, sub or nothing (null) for a member of the group.
drop function if exists public.set_member_lineup(uuid, uuid, text);
create function public.set_member_lineup(p_group uuid, p_user uuid, p_lineup text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not private.can_manage_roster(p_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_lineup is not null and p_lineup not in ('starter', 'sub') then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  update public.group_members set lineup = p_lineup where group_id = p_group and user_id = p_user;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.set_member_lineup(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_lineup(uuid, uuid, text) to authenticated;

-- Games found with the team, written by the staff's desktop. p_games: a JSON array (200 at most) of
-- { guest_id, match_id, queue_id, played_at, win, teammates }. A game already recorded is left as it is.
-- Returns how many rows were added. Every guest must be an unmerged guest of p_group.
drop function if exists public.record_guest_games(uuid, jsonb);
create function public.record_guest_games(p_group uuid, p_games jsonb)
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

-- Merge confirmed by the staff (Cyber B1). The staff says "this member IS this guest". The server checks that the
-- member is in the guest's group and holds, verified, the guest's own puuid (same Riot account as declared), so the
-- staff cannot attach a guest to an unrelated account. Errors: FORBIDDEN, NOT_FOUND (no such guest for the caller,
-- or the user is not a member), NOT_MATCHING (the member does not hold that verified puuid, or the guest has none),
-- ALREADY_MERGED. Returns nothing.
drop function if exists public.confirm_guest_merge(uuid, uuid);
create function public.confirm_guest_merge(p_guest uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_guest public.group_guest_players;
  v_member public.group_members;
  v_took_lineup boolean := false;
  v_took_trial boolean := false;
begin
  select * into v_guest from public.group_guest_players where id = p_guest for update;
  if v_guest.id is null or private.group_role(v_guest.group_id, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_manage_roster(v_guest.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_guest.merged_user_id is not null then
    raise exception 'ALREADY_MERGED' using errcode = 'P0001';
  end if;
  select * into v_member from public.group_members where group_id = v_guest.group_id and user_id = p_user for update;
  if v_member.user_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_guest.puuid is null or v_member.puuid is distinct from v_guest.puuid or v_member.puuid_status is distinct from 'verified' then
    raise exception 'NOT_MATCHING' using errcode = 'P0001';
  end if;
  if v_member.lineup is null and v_guest.lineup is not null then
    update public.group_members set lineup = v_guest.lineup where group_id = v_guest.group_id and user_id = p_user;
    v_took_lineup := true;
  end if;
  update public.trial_candidates set user_id = p_user where guest_id = v_guest.id and user_id is null;
  v_took_trial := found;
  update public.group_guest_players set
    merged_user_id = p_user, merged_at = now(), merged_by = v_uid, merge_candidate_user_id = null,
    merge_took_lineup = v_took_lineup, merge_took_trial = v_took_trial
  where id = v_guest.id;
end;
$$;
revoke all on function public.confirm_guest_merge(uuid, uuid) from public, anon;
grant execute on function public.confirm_guest_merge(uuid, uuid) to authenticated;

-- Undoes a merge (staff): the guest is back in the roster, and what the merge changed is put back (the member's
-- lineup when it was taken from the guest and not changed since, the trial file's account when the merge set it).
-- Errors: FORBIDDEN, NOT_FOUND, NOT_MERGED.
drop function if exists public.undo_guest_merge(uuid);
create function public.undo_guest_merge(p_guest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_guest public.group_guest_players;
begin
  select * into v_guest from public.group_guest_players where id = p_guest for update;
  if v_guest.id is null or private.group_role(v_guest.group_id, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_manage_roster(v_guest.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_guest.merged_user_id is null then
    raise exception 'NOT_MERGED' using errcode = 'P0001';
  end if;
  if v_guest.merge_took_lineup then
    update public.group_members set lineup = null
    where group_id = v_guest.group_id and user_id = v_guest.merged_user_id and lineup is not distinct from v_guest.lineup;
  end if;
  if v_guest.merge_took_trial then
    update public.trial_candidates set user_id = null where guest_id = v_guest.id and user_id = v_guest.merged_user_id;
  end if;
  update public.group_guest_players set
    merged_user_id = null, merged_at = null, merged_by = null, merge_took_lineup = false, merge_took_trial = false
  where id = v_guest.id;
end;
$$;
revoke all on function public.undo_guest_merge(uuid) from public, anon;
grant execute on function public.undo_guest_merge(uuid) to authenticated;
