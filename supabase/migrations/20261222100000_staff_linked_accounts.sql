-- 12/12 (user decision, DECISIONS 12/12 « Comptes secondaires reliés par le staff », maquette
-- docs/design/comptes-staff-12-12, validated with the user's answers relayed by the Chief):
-- the staff links a Riot account (a smurf, another account) to a player of the group: a confirmed member who has not
-- linked all their accounts, or a player created by hand (guest, trial). The account then counts as that player
-- EVERYWHERE (sessions, collective stats, trial file, comparison, SoloQ, and the confirmed player's own dashboard).
--
-- Rules (server side, whatever the client does):
--   - who links or unlinks: owner, coach, manager and analyst of the group (the user's answer 3: the analyst links too);
--     every member of the group reads the links, with who linked what and when;
--   - the target is a member of the group or a guest of the group (not merged);
--   - a puuid is linked to ONE player of the group (unique index) and never when it already belongs to someone else:
--     the main of another member (any group, « main wins », Cyber LA1), a verified linked account of another user
--     (member_riot_accounts), the main of another guest of the group. Such a link becomes 'conflict', puuid cleared;
--   - the puuid is never written by a client: a Riot ID / op.gg link is resolved by the Edge Function
--     resolve-staff-linked-account (service role); an account seen in a team session is taken from that session's
--     stored match (staff_link_session_account checks the session is the group's and the puuid played in it);
--   - the confirmed player removes a link made to them on their own (refuse_staff_linked_account, the user's answer
--     1): the link is deleted and a refusal is kept, so the staff can never link that account to that player again
--     (the refusal is the trace of the block, readable by the player and the staff).
-- Cyber review 12/12 (docs/AUDIT_SECURITE.md): SL-1 a guest main verified later releases the staff link of that puuid,
-- SL-2 the DevAdmin guard on the new tables, SL-3 (the Chief's decision) a refusal holds on the PUUID (a refusal made
-- before the account was resolved gets its puuid as soon as it is known, so a new Riot ID does not get around it) and the
-- links of a guest merged into a member move to that member, through the guard (their refusals apply).
-- NOT APPLIED: Cyber review, then the user's go relayed by the Chief. Rollback: supabase/rollback/20261222100000_rollback.sql.
-- Re-runnable. No semicolon inside a comment.

create table if not exists public.group_staff_linked_accounts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  target_user_id uuid references auth.users (id) on delete cascade,
  target_guest_id uuid references public.group_guest_players (id) on delete cascade,
  game_name text not null check (length(btrim(game_name)) between 1 and 32),
  tag_line text not null check (length(btrim(tag_line)) between 1 and 8),
  platform text not null check (platform in ('BR1', 'EUN1', 'EUW1', 'JP1', 'KR', 'LA1', 'LA2', 'ME1', 'NA1', 'OC1', 'PH2', 'RU', 'SG2', 'TH2', 'TR1', 'TW2', 'VN2')),
  puuid text check (puuid is null or puuid ~ '^[A-Za-z0-9_-]{20,100}$'),
  puuid_status text check (puuid_status is null or puuid_status in ('verified', 'not_found', 'conflict', 'refused')),
  source text not null default 'riot_id' check (source in ('riot_id', 'opgg', 'session')),
  source_session_id uuid references public.team_sessions (id) on delete set null,
  linked_by uuid references auth.users (id) on delete set null,
  linked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint group_staff_linked_accounts_one_target check (num_nonnulls(target_user_id, target_guest_id) = 1)
);

-- One player per puuid in a group, and one row per Riot ID in a group (case and spaces ignored).
create unique index if not exists group_staff_linked_accounts_puuid_uniq
  on public.group_staff_linked_accounts (group_id, puuid) where puuid is not null;
create unique index if not exists group_staff_linked_accounts_riot_id_uniq
  on public.group_staff_linked_accounts (group_id, lower(regexp_replace(game_name, '\s', '', 'g')), lower(regexp_replace(tag_line, '\s', '', 'g')));
create index if not exists group_staff_linked_accounts_target_user_idx on public.group_staff_linked_accounts (target_user_id);
create index if not exists group_staff_linked_accounts_target_guest_idx on public.group_staff_linked_accounts (target_guest_id);
create index if not exists group_staff_linked_accounts_puuid_idx on public.group_staff_linked_accounts (puuid) where puuid is not null;

create table if not exists public.staff_linked_account_refusals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  puuid text,
  game_name text not null,
  tag_line text not null,
  platform text,
  linked_by uuid references auth.users (id) on delete set null,
  refused_at timestamptz not null default now()
);
create unique index if not exists staff_linked_account_refusals_puuid_uniq
  on public.staff_linked_account_refusals (group_id, user_id, puuid) where puuid is not null;
create unique index if not exists staff_linked_account_refusals_riot_id_uniq
  on public.staff_linked_account_refusals (group_id, user_id, lower(regexp_replace(game_name, '\s', '', 'g')), lower(regexp_replace(tag_line, '\s', '', 'g')));

-- Re-run on a table created by an earlier version of this file.
alter table public.staff_linked_account_refusals add column if not exists platform text;

alter table public.group_staff_linked_accounts enable row level security;
alter table public.staff_linked_account_refusals enable row level security;

-- Who may link: the roster staff and the analyst.
create or replace function private.can_link_accounts(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_group_role(p_group, array['owner', 'coach', 'manager', 'analyst'], p_user) $$;
revoke all on function private.can_link_accounts(uuid, uuid) from public, anon;
grant execute on function private.can_link_accounts(uuid, uuid) to authenticated;

-- Read: every member of the group (the roster is read the same way). Refusals: the player concerned and the staff.
drop policy if exists group_staff_linked_accounts_read on public.group_staff_linked_accounts;
create policy group_staff_linked_accounts_read on public.group_staff_linked_accounts
  for select to authenticated using (private.group_role(group_id, (select auth.uid())) is not null);
drop policy if exists staff_linked_account_refusals_read on public.staff_linked_account_refusals;
create policy staff_linked_account_refusals_read on public.staff_linked_account_refusals
  for select to authenticated using (user_id = (select auth.uid()) or private.can_link_accounts(group_id, (select auth.uid())));

-- No client write at all: every write goes through the functions below (the service role bypasses grants).
revoke all on public.group_staff_linked_accounts from anon, authenticated;
revoke all on public.staff_linked_account_refusals from anon, authenticated;
grant select on public.group_staff_linked_accounts to authenticated;
grant select on public.staff_linked_account_refusals to authenticated;

-- Whatever writes (an RPC, the Edge Function, a service script): a puuid that is someone else's, or that the target
-- player refused, is never stored as verified. Also checks the target belongs to the group.
create or replace function private.group_staff_linked_accounts_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  new.game_name := btrim(new.game_name);
  new.tag_line := btrim(new.tag_line);
  new.updated_at := now();
  -- The target is checked when it is set (never on a later update, so releasing a puuid never fails).
  if tg_op = 'UPDATE' and new.target_user_id is not distinct from old.target_user_id
     and new.target_guest_id is not distinct from old.target_guest_id and new.group_id = old.group_id then
    null;
  elsif new.target_user_id is not null and private.group_role(new.group_id, new.target_user_id) is null then
    raise exception 'INVALID_TARGET' using errcode = '22023';
  elsif new.target_guest_id is not null and not exists (
    select 1 from public.group_guest_players g where g.id = new.target_guest_id and g.group_id = new.group_id
  ) then
    raise exception 'INVALID_TARGET' using errcode = '22023';
  end if;
  if new.puuid is null then
    return new;
  end if;
  v_status := case
    when new.target_user_id is not null and exists (
      select 1 from public.staff_linked_account_refusals r
      where r.group_id = new.group_id and r.user_id = new.target_user_id
        and (r.puuid = new.puuid or (r.puuid is null
          and lower(regexp_replace(r.game_name, '\s', '', 'g')) = lower(regexp_replace(new.game_name, '\s', '', 'g'))
          and lower(regexp_replace(r.tag_line, '\s', '', 'g')) = lower(regexp_replace(new.tag_line, '\s', '', 'g'))))
    ) then 'refused'
    -- « main wins »: another user's verified main, in any group.
    when exists (
      select 1 from public.group_members m
      where m.puuid = new.puuid and m.puuid_status = 'verified' and m.user_id is distinct from new.target_user_id
    ) then 'conflict'
    -- Another user's verified linked account, wherever it was declared.
    when exists (
      select 1 from public.member_riot_accounts a
      where a.puuid = new.puuid and a.puuid_status = 'verified' and a.user_id is distinct from new.target_user_id
    ) then 'conflict'
    -- The main of another guest of the group (not merged).
    when exists (
      select 1 from public.group_guest_players g
      where g.group_id = new.group_id and g.puuid = new.puuid and g.merged_user_id is null
        and g.id is distinct from new.target_guest_id
    ) then 'conflict'
    else null
  end;
  if v_status = 'refused' then
    -- SL-3: an unresolved refusal of that Riot ID now knows its puuid (a later Riot ID cannot get around it).
    update public.staff_linked_account_refusals r set puuid = new.puuid
    where r.group_id = new.group_id and r.user_id = new.target_user_id and r.puuid is null
      and lower(regexp_replace(r.game_name, '\s', '', 'g')) = lower(regexp_replace(new.game_name, '\s', '', 'g'))
      and lower(regexp_replace(r.tag_line, '\s', '', 'g')) = lower(regexp_replace(new.tag_line, '\s', '', 'g'))
      and not exists (select 1 from public.staff_linked_account_refusals o where o.group_id = r.group_id and o.user_id = r.user_id and o.puuid = new.puuid);
  end if;
  if v_status is not null then
    new.puuid := null;
    new.puuid_status := v_status;
  end if;
  return new;
end;
$$;
revoke all on function private.group_staff_linked_accounts_guard() from public, anon, authenticated;
drop trigger if exists group_staff_linked_accounts_guard on public.group_staff_linked_accounts;
create trigger group_staff_linked_accounts_guard
  before insert or update on public.group_staff_linked_accounts
  for each row execute function private.group_staff_linked_accounts_guard();

-- « Main wins » the other way: when someone's main or own linked account becomes verified, a staff link of that puuid
-- to ANOTHER player is released ('conflict', puuid cleared).
create or replace function private.staff_links_release_on_main()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.puuid is not null and new.puuid_status = 'verified'
     and (tg_op = 'INSERT' or new.puuid is distinct from old.puuid or new.puuid_status is distinct from old.puuid_status) then
    update public.group_staff_linked_accounts
    set puuid = null, puuid_status = 'conflict'
    where puuid = new.puuid and target_user_id is distinct from new.user_id;
  end if;
  return null;
end;
$$;
revoke all on function private.staff_links_release_on_main() from public, anon, authenticated;
drop trigger if exists group_members_release_staff_links on public.group_members;
create trigger group_members_release_staff_links
  after insert or update of puuid, puuid_status on public.group_members
  for each row execute function private.staff_links_release_on_main();
drop trigger if exists member_riot_accounts_release_staff_links on public.member_riot_accounts;
create trigger member_riot_accounts_release_staff_links
  after insert or update of puuid, puuid_status on public.member_riot_accounts
  for each row execute function private.staff_links_release_on_main();

-- A member who leaves the group takes the links made to them in that group with them (their refusals stay).
create or replace function private.staff_links_drop_on_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.group_staff_linked_accounts where group_id = old.group_id and target_user_id = old.user_id;
  return null;
end;
$$;
revoke all on function private.staff_links_drop_on_leave() from public, anon, authenticated;
drop trigger if exists group_members_drop_staff_links on public.group_members;
create trigger group_members_drop_staff_links
  after delete on public.group_members
  for each row execute function private.staff_links_drop_on_leave();

-- The target given to the functions: exactly one of a member or a guest of the group.
create or replace function private.staff_link_target_ok(p_group uuid, p_user uuid, p_guest uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select num_nonnulls(p_user, p_guest) = 1 and (
    (p_user is not null and private.group_role(p_group, p_user) is not null)
    or (p_guest is not null and exists (
      select 1 from public.group_guest_players g where g.id = p_guest and g.group_id = p_group and g.merged_user_id is null
    ))
  )
$$;
revoke all on function private.staff_link_target_ok(uuid, uuid, uuid) from public, anon;
grant execute on function private.staff_link_target_ok(uuid, uuid, uuid) to authenticated;

-- Abuse guard shared by both link functions: 10 links per player, 100 per group.
create or replace function private.staff_link_limits(p_group uuid, p_user uuid, p_guest uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('group_staff_linked_accounts:' || p_group::text, 0));
  if (select count(*) from public.group_staff_linked_accounts where group_id = p_group) >= 100
     or (select count(*) from public.group_staff_linked_accounts
         where group_id = p_group and (target_user_id = p_user or target_guest_id = p_guest)) >= 10 then
    raise exception 'LIMIT' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.staff_link_limits(uuid, uuid, uuid) from public, anon, authenticated;

-- 1. A Riot ID (typed or read from an op.gg link): stored unresolved, the Edge Function resolves it next.
drop function if exists public.staff_link_account(uuid, uuid, uuid, text, text, text, text);
create function public.staff_link_account(
  p_group uuid, p_target_user uuid, p_target_guest uuid, p_game_name text, p_tag_line text, p_platform text,
  p_source text default 'riot_id'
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
  if v_uid is null or not private.can_link_accounts(p_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not private.staff_link_target_ok(p_group, p_target_user, p_target_guest) then
    raise exception 'INVALID_TARGET' using errcode = '22023';
  end if;
  if coalesce(p_source, 'riot_id') not in ('riot_id', 'opgg') then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  if p_target_user is not null and exists (
    select 1 from public.staff_linked_account_refusals r
    where r.group_id = p_group and r.user_id = p_target_user
      and lower(regexp_replace(r.game_name, '\s', '', 'g')) = lower(regexp_replace(coalesce(p_game_name, ''), '\s', '', 'g'))
      and lower(regexp_replace(r.tag_line, '\s', '', 'g')) = lower(regexp_replace(coalesce(p_tag_line, ''), '\s', '', 'g'))
  ) then
    raise exception 'REFUSED' using errcode = 'P0001';
  end if;
  perform private.staff_link_limits(p_group, p_target_user, p_target_guest);
  begin
    insert into public.group_staff_linked_accounts (group_id, target_user_id, target_guest_id, game_name, tag_line, platform, source, linked_by)
    values (p_group, p_target_user, p_target_guest, p_game_name, p_tag_line, upper(btrim(p_platform)), coalesce(p_source, 'riot_id'), v_uid)
    returning id into v_id;
  exception
    when unique_violation then raise exception 'DUPLICATE' using errcode = '23505';
    when check_violation or not_null_violation then raise exception 'INVALID' using errcode = '22023';
  end;
  return v_id;
end;
$$;
revoke all on function public.staff_link_account(uuid, uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.staff_link_account(uuid, uuid, uuid, text, text, text, text) to authenticated;

-- 2. An account seen in one of the group's team sessions: the Riot ID, platform and puuid are read from the stored
-- match on the server (the client only names the game and the puuid), so no Riot call is needed. Returns the link id
-- and its status ('verified', or 'conflict' / 'refused' when the account is someone else's or was refused).
drop function if exists public.staff_link_session_account(uuid, uuid, uuid, uuid, text);
create function public.staff_link_session_account(
  p_group uuid, p_target_user uuid, p_target_guest uuid, p_session_game uuid, p_puuid text
)
returns table (id uuid, puuid_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session uuid;
  v_match jsonb;
  v_part jsonb;
  v_platform text;
  v_target_puuids text[];
  v_id uuid;
begin
  if v_uid is null or not private.can_link_accounts(p_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not private.staff_link_target_ok(p_group, p_target_user, p_target_guest) then
    raise exception 'INVALID_TARGET' using errcode = '22023';
  end if;
  if p_puuid is null or p_puuid !~ '^[A-Za-z0-9_-]{20,100}$' then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  select g.session_id, g.match_json into v_session, v_match
  from public.team_session_games g join public.team_sessions s on s.id = g.session_id
  where g.id = p_session_game and s.group_id = p_group;
  if v_session is null or v_match is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  select p into v_part from jsonb_array_elements(coalesce(v_match -> 'info' -> 'participants', '[]'::jsonb)) p
  where p ->> 'puuid' = p_puuid limit 1;
  if v_part is null then
    raise exception 'NOT_IN_GAME' using errcode = 'P0002';
  end if;
  -- The target already played that game on another account: it cannot be theirs.
  v_target_puuids := array_remove(array[
    (select m.puuid from public.group_members m where m.group_id = p_group and m.user_id = p_target_user and m.puuid_status = 'verified'),
    (select g.puuid from public.group_guest_players g where g.id = p_target_guest)
  ], null);
  if exists (
    select 1 from jsonb_array_elements(v_match -> 'info' -> 'participants') p
    where p ->> 'puuid' = any(v_target_puuids) and p ->> 'puuid' <> p_puuid
  ) then
    raise exception 'SAME_GAME' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.group_staff_linked_accounts l where l.group_id = p_group and l.puuid = p_puuid) then
    raise exception 'DUPLICATE' using errcode = '23505';
  end if;
  if p_target_user is not null and exists (
    select 1 from public.staff_linked_account_refusals r where r.group_id = p_group and r.user_id = p_target_user and r.puuid = p_puuid
  ) then
    raise exception 'REFUSED' using errcode = 'P0001';
  end if;
  v_platform := upper(coalesce(nullif(v_match -> 'info' ->> 'platformId', ''), split_part(v_match -> 'metadata' ->> 'matchId', '_', 1)));
  perform private.staff_link_limits(p_group, p_target_user, p_target_guest);
  begin
    insert into public.group_staff_linked_accounts (
      group_id, target_user_id, target_guest_id, game_name, tag_line, platform, puuid, puuid_status, source, source_session_id, linked_by
    ) values (
      p_group, p_target_user, p_target_guest,
      coalesce(nullif(btrim(v_part ->> 'riotIdGameName'), ''), nullif(btrim(v_part ->> 'summonerName'), ''), 'Unknown'),
      coalesce(nullif(btrim(v_part ->> 'riotIdTagline'), ''), '-'),
      v_platform, p_puuid, 'verified', 'session', v_session, v_uid
    )
    returning group_staff_linked_accounts.id into v_id;
  exception
    when unique_violation then raise exception 'DUPLICATE' using errcode = '23505';
    when check_violation or not_null_violation then raise exception 'INVALID' using errcode = '22023';
  end;
  return query select l.id, l.puuid_status from public.group_staff_linked_accounts l where l.id = v_id;
end;
$$;
revoke all on function public.staff_link_session_account(uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.staff_link_session_account(uuid, uuid, uuid, uuid, text) to authenticated;

-- 3. The staff unlinks: the account becomes unknown again (its games stay, they no longer count for the player).
drop function if exists public.staff_unlink_account(uuid);
create function public.staff_unlink_account(p_link uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid;
begin
  select group_id into v_group from public.group_staff_linked_accounts where id = p_link;
  if v_group is null or private.group_role(v_group, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can_link_accounts(v_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  delete from public.group_staff_linked_accounts where id = p_link;
end;
$$;
revoke all on function public.staff_unlink_account(uuid) from public, anon;
grant execute on function public.staff_unlink_account(uuid) to authenticated;

-- 4. The confirmed player refuses a link made to them: deleted, and refused for good (the staff cannot link it to them
-- again, they still can to another player). Only the player concerned, for links made to them.
drop function if exists public.refuse_staff_linked_account(uuid);
create function public.refuse_staff_linked_account(p_link uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.group_staff_linked_accounts;
begin
  select * into v_row from public.group_staff_linked_accounts where id = p_link for update;
  if v_row.id is null or v_uid is null or v_row.target_user_id is distinct from v_uid then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  insert into public.staff_linked_account_refusals (group_id, user_id, puuid, game_name, tag_line, platform, linked_by)
  values (v_row.group_id, v_uid, v_row.puuid, v_row.game_name, v_row.tag_line, v_row.platform, v_row.linked_by)
  on conflict do nothing;
  delete from public.group_staff_linked_accounts where id = p_link;
end;
$$;
revoke all on function public.refuse_staff_linked_account(uuid) from public, anon;
grant execute on function public.refuse_staff_linked_account(uuid) to authenticated;

-- SL-1: a guest's main verified (after a staff link gave that puuid to another player of the group) releases that link,
-- so the games never count twice. Same group, another target, guest not merged.
create or replace function private.staff_links_release_on_guest_main()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.puuid is not null and new.puuid_status = 'verified' and new.merged_user_id is null
     and (tg_op = 'INSERT' or new.puuid is distinct from old.puuid or new.puuid_status is distinct from old.puuid_status) then
    update public.group_staff_linked_accounts
    set puuid = null, puuid_status = 'conflict'
    where group_id = new.group_id and puuid = new.puuid and target_guest_id is distinct from new.id;
  end if;
  return null;
end;
$$;
revoke all on function private.staff_links_release_on_guest_main() from public, anon, authenticated;
drop trigger if exists group_guest_players_release_staff_links on public.group_guest_players;
create trigger group_guest_players_release_staff_links
  after insert or update of puuid, puuid_status on public.group_guest_players
  for each row execute function private.staff_links_release_on_guest_main();

-- SL-3 (the Chief's decision): when the staff merges a guest into a member, the links made to the guest move to the
-- member. The move goes through the guard: the member's refusals and the « main wins » rules apply.
create or replace function private.staff_links_follow_guest_merge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.merged_user_id is not null and old.merged_user_id is distinct from new.merged_user_id then
    update public.group_staff_linked_accounts
    set target_user_id = new.merged_user_id, target_guest_id = null
    where target_guest_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function private.staff_links_follow_guest_merge() from public, anon, authenticated;
drop trigger if exists group_guest_players_staff_links_follow_merge on public.group_guest_players;
create trigger group_guest_players_staff_links_follow_merge
  after update of merged_user_id on public.group_guest_players
  for each row execute function private.staff_links_follow_guest_merge();

-- SL-3: a refusal that learns its puuid (the refuse RPC, or resolve-staff-linked-account for a refusal made before the
-- account was resolved) refuses at once any link of that puuid to that player.
create or replace function private.staff_refusal_applies()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.puuid is not null and (tg_op = 'INSERT' or new.puuid is distinct from old.puuid) then
    update public.group_staff_linked_accounts
    set puuid = null, puuid_status = 'refused'
    where group_id = new.group_id and target_user_id = new.user_id and puuid = new.puuid;
  end if;
  return null;
end;
$$;
revoke all on function private.staff_refusal_applies() from public, anon, authenticated;
drop trigger if exists staff_linked_account_refusals_apply on public.staff_linked_account_refusals;
create trigger staff_linked_account_refusals_apply
  after insert or update of puuid on public.staff_linked_account_refusals
  for each row execute function private.staff_refusal_applies();

-- The Chief's decision (12/12, after Cyber (a)): the confirmed player is told in the app when the staff links an account
-- to them (« Compte X relié par le staff »), with a link to their accounts and a Refuse button there. A new notification
-- type, muted like any other in the notification preferences (private.notify reads them). Sent once the link is
-- VERIFIED (a session link at once, a Riot ID once the server resolved it, a guest's link when the guest is merged into
-- them), never to the staff member who links their own account.
-- The type list is the production one (12/12) plus the new type. A later migration that rewrites the list must keep it.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in ('review_comment','objective_assigned','scrim_created','scrim_updated','scrim_reminder_24h','scrim_reminder_1h','player_inactive','task_assigned','objective_overdue','wellbeing_alert','mention','review_pending','scrim_low_availability','scrim_availability_missing','dev_plan_period_ending','weekly_load_alert','calendar_event_request','event_declined','event_confirmed','staff_roles_changed','member_staff_roles_changed','dossier_published','event_response_reminder','event_request_accepted','event_request_declined','tournament_week_reminder','tournament_result_question','wellbeing_low_suggestion','wellbeing_event_at_risk','wellbeing_recovery_check','wellbeing_scrim_cancel_planned','wellbeing_sub_needed','wellbeing_event_cleared','wellbeing_scrim_auto_cancelled','review_shared','review_coach_note','group_ownership_received','staff_account_linked'));

create or replace function private.staff_link_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.target_user_id is null or new.puuid_status is distinct from 'verified' or new.linked_by is not distinct from new.target_user_id then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.puuid_status is not distinct from 'verified' and old.target_user_id is not distinct from new.target_user_id then
    return null;
  end if;
  -- Cyber N-1: unlinking and linking again in a loop does not notify again within 24 h (same player, same Riot ID).
  if exists (
    select 1 from public.notifications n
    where n.user_id = new.target_user_id and n.type = 'staff_account_linked' and n.created_at > now() - interval '24 hours'
      and lower(n.data ->> 'gameName') = lower(new.game_name) and lower(n.data ->> 'tagLine') = lower(new.tag_line)
  ) then
    return null;
  end if;
  perform private.notify(new.target_user_id, 'staff_account_linked', jsonb_build_object(
    'groupId', new.group_id,
    'groupName', (select g.name from public.groups g where g.id = new.group_id),
    'linkId', new.id,
    'gameName', new.game_name,
    'tagLine', new.tag_line,
    'byName', coalesce((select m.display_name from public.group_members m where m.group_id = new.group_id and m.user_id = new.linked_by), '')
  ), '/settings?section=comptes');
  return null;
end;
$$;
revoke all on function private.staff_link_notify() from public, anon, authenticated;
drop trigger if exists group_staff_linked_accounts_notify on public.group_staff_linked_accounts;
create trigger group_staff_linked_accounts_notify
  after insert or update of puuid_status, target_user_id on public.group_staff_linked_accounts
  for each row execute function private.staff_link_notify();

-- No Realtime publication (incident 30/11: DELETE events leak keys): the apps read on open, like the roster.

-- SL-2: the DevAdmin guard on the new tables (convention of 20261211100100).
select private.devadmin_guard_all();
