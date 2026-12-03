-- 02/12 (user decision, DECISIONS 02/12): « je ne veux pas que tu comptes ses différents accounts comme des joueurs
-- différents mais que tu les combines ». A member's linked Riot accounts (secondary accounts linked on their own PC)
-- are published, so every app of the group combines them into ONE player everywhere (Stats collectives, session sheets,
-- Bilan, Champion Pool), desktop and web.
--
-- What is published: Riot ID (game name + tag), platform, and the puuid the SERVER verified. Nothing else.
-- Security, same model as group_members.puuid (#38, CyberSecurity 19/11):
--   - the owner of the accounts writes the Riot ID and platform only (insert, delete; no update: a new Riot ID is a new
--     row). puuid and puuid_status are never written by a client (column grants + trigger): the verify-member-puuid
--     Edge Function resolves the Riot ID through the proxy and writes them with the service role;
--   - an account another user already holds as verified (main in group_members, or linked here) is a 'conflict', never
--     verified twice: nobody can annex someone else's account by linking it;
--   - read: the owner, and the members of any group the owner belongs to (no other group, no anon);
--   - at most 10 accounts per user.
-- The apps only USE verified rows (memberMatch.ts). Cyber LA1 « main wins »: when verify-member-puuid verifies a
-- member's MAIN account, another user's linked row with that puuid is set to conflict; and in the matchers a puuid two
-- different members claim matches nobody (like D2). Not applied anywhere yet: Cyber review, then the user's go.
-- Rollback: supabase/rollback/20261202160000_rollback.sql.

create table if not exists public.member_riot_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_name text not null check (length(btrim(game_name)) between 3 and 16),
  tag_line text not null check (length(btrim(tag_line)) between 2 and 5),
  platform text not null check (platform in ('BR1', 'EUN1', 'EUW1', 'JP1', 'KR', 'LA1', 'LA2', 'ME1', 'NA1', 'OC1', 'PH2', 'RU', 'SG2', 'TH2', 'TR1', 'TW2', 'VN2')),
  puuid text check (puuid is null or puuid ~ '^[A-Za-z0-9_-]{20,100}$'),
  puuid_status text check (puuid_status is null or puuid_status in ('verified', 'not_found', 'conflict')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per Riot ID per user (case and spaces ignored).
create unique index if not exists member_riot_accounts_user_riot_id_uniq
  on public.member_riot_accounts (user_id, lower(regexp_replace(game_name, '\s', '', 'g')), lower(regexp_replace(tag_line, '\s', '', 'g')));
-- One verified owner per puuid across all users (the function reports a clash as 'conflict').
create unique index if not exists member_riot_accounts_puuid_uniq
  on public.member_riot_accounts (puuid) where puuid is not null;
create index if not exists member_riot_accounts_user_idx on public.member_riot_accounts (user_id);

alter table public.member_riot_accounts enable row level security;

-- Does the caller share a group with `p_user` (or is it them)? Security definer: reads group_members past its RLS.
create or replace function private.shares_group_with(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and (
    p_user = (select auth.uid())
    or exists (
      select 1 from public.group_members a
      join public.group_members b on b.group_id = a.group_id
      where a.user_id = (select auth.uid()) and b.user_id = p_user
    )
  )
$$;
revoke all on function private.shares_group_with(uuid) from public, anon;
grant execute on function private.shares_group_with(uuid) to authenticated;

drop policy if exists member_riot_accounts_read on public.member_riot_accounts;
create policy member_riot_accounts_read on public.member_riot_accounts
  for select to authenticated using (private.shares_group_with(user_id));
drop policy if exists member_riot_accounts_insert on public.member_riot_accounts;
create policy member_riot_accounts_insert on public.member_riot_accounts
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists member_riot_accounts_delete on public.member_riot_accounts;
create policy member_riot_accounts_delete on public.member_riot_accounts
  for delete to authenticated using (user_id = (select auth.uid()));

-- Clients insert the Riot ID and platform only; no client update at all (the service role bypasses grants).
revoke all on public.member_riot_accounts from anon, authenticated;
grant select, delete on public.member_riot_accounts to authenticated;
grant insert (game_name, tag_line, platform) on public.member_riot_accounts to authenticated;

-- A client insert always starts unverified and belongs to the caller; at most 10 accounts per user.
create or replace function private.member_riot_accounts_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.user_id := (select auth.uid());
    new.puuid := null;
    new.puuid_status := null;
  end if;
  new.game_name := btrim(new.game_name);
  new.tag_line := btrim(new.tag_line);
  -- Cyber LA3: two inserts at once cannot both pass the cap (one lock per user, released at the end of the transaction).
  perform pg_advisory_xact_lock(hashtextextended('member_riot_accounts:' || new.user_id::text, 0));
  if (select count(*) from public.member_riot_accounts where user_id = new.user_id) >= 10 then
    raise exception 'TOO_MANY_ACCOUNTS' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.member_riot_accounts_guard() from public, anon, authenticated;
drop trigger if exists member_riot_accounts_guard on public.member_riot_accounts;
create trigger member_riot_accounts_guard
  before insert on public.member_riot_accounts
  for each row execute function private.member_riot_accounts_guard();

-- Cyber LA1 « the main wins », enforced by the database whatever writes (the function, a service script):
--   1. a linked account is never stored as verified with a puuid another user holds as a verified MAIN (any group):
--      it becomes 'conflict', puuid cleared;
--   2. when a member's MAIN becomes verified with a puuid, any other user's linked row with it is released the same way.
create or replace function private.member_riot_accounts_main_wins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.puuid is not null and exists (
    select 1 from public.group_members m
    where m.puuid = new.puuid and m.puuid_status = 'verified' and m.user_id <> new.user_id
  ) then
    new.puuid := null;
    new.puuid_status := 'conflict';
  end if;
  return new;
end;
$$;
revoke all on function private.member_riot_accounts_main_wins() from public, anon, authenticated;
drop trigger if exists member_riot_accounts_main_wins on public.member_riot_accounts;
create trigger member_riot_accounts_main_wins
  before insert or update of puuid, puuid_status on public.member_riot_accounts
  for each row execute function private.member_riot_accounts_main_wins();

create or replace function private.group_members_main_releases_linked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.puuid is not null and new.puuid_status = 'verified'
     and (tg_op = 'INSERT' or new.puuid is distinct from old.puuid or new.puuid_status is distinct from old.puuid_status) then
    update public.member_riot_accounts
    set puuid = null, puuid_status = 'conflict', updated_at = now()
    where puuid = new.puuid and user_id <> new.user_id;
  end if;
  return null;
end;
$$;
revoke all on function private.group_members_main_releases_linked() from public, anon, authenticated;
drop trigger if exists group_members_main_releases_linked on public.group_members;
create trigger group_members_main_releases_linked
  after insert or update of puuid, puuid_status on public.group_members
  for each row execute function private.group_members_main_releases_linked();

-- No Realtime publication (incident 30/11: DELETE events leak keys); the apps read on open, like the roster.
