-- Team link generator (user request of 10/12/2026, docs/DECISIONS.md). NOT APPLIED: Cyber review, then the user's go.
--
-- One action (create_team_invite_pack) creates a new team group owned by the caller and 7 single-use invite links
-- (public.access_invite_links, 20261202170000) tied to it. Each person who creates an account through one of those
-- links is placed in the group as a player (bind_invite_link_user, called by the redeem-invite-link Edge Function
-- once the account exists). The group then has 8 people: the generator, owner (beta oversight), and the 7.
-- The owner can hand ownership to a member (transfer_group_ownership) and stays in the group with a staff role.
--
-- Gate: app admins only (private.is_app_admin, table public.app_admins), not a group owner. These links CREATE
-- ACCOUNTS during the closed beta; only admins may do that today (create_access_invite_link), so the same flag.
--
-- Security:
--   - tokens: 32 random bytes (gen_random_bytes), base64url, returned once; only sha256(token) is stored;
--   - single use (claim_invite_link, atomic), expiry (1-14 days, 7 by default), revocable one by one
--     (revoke_access_invite_link) or the whole pack (revoke_team_invite_pack); a revoked unused link is deleted
--     (20261210183000);
--   - rate limits: 3 packs per admin per 24 h, the pending-link quota (private.invite_link_quota, 20) counts the 7,
--     the owner's 10-group limit (create_group); account creation keeps the Edge Function's per-IP limits;
--   - a link binds one account only (used_by set once); joining needs the pack's group to still exist;
--   - every function: security definer, search_path = '', execute revoked from public/anon.
-- Re-runnable: if not exists, create or replace.

create extension if not exists pgcrypto with schema extensions;

-- 1. The pack -------------------------------------------------------------------------------------------------------

create table if not exists public.team_invite_packs (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  created_by  uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  seats       integer not null default 7 check (seats between 1 and 7)
);
create index if not exists team_invite_packs_creator_idx on public.team_invite_packs (created_by, created_at desc);
create index if not exists team_invite_packs_group_idx on public.team_invite_packs (group_id);
alter table public.team_invite_packs enable row level security;

drop policy if exists team_invite_packs_read_own on public.team_invite_packs;
create policy team_invite_packs_read_own on public.team_invite_packs for select to authenticated
  using (created_by = (select auth.uid()) and private.is_app_admin());
revoke all on public.team_invite_packs from anon, authenticated;
grant select on public.team_invite_packs to authenticated;

-- A link of a pack. Deleting the group deletes its links too: a pack link never turns into a plain account link.
alter table public.access_invite_links add column if not exists pack_id uuid references public.team_invite_packs (id) on delete cascade;
create index if not exists access_invite_links_pack_idx on public.access_invite_links (pack_id) where pack_id is not null;
grant select (pack_id) on public.access_invite_links to authenticated;

/** Packs an admin may create per 24 h. */
create or replace function private.team_pack_daily_limit() returns integer language sql immutable set search_path = '' as $$ select 3 $$;
revoke all on function private.team_pack_daily_limit() from public, anon, authenticated;

-- 2. Creating a pack ------------------------------------------------------------------------------------------------

create or replace function public.create_team_invite_pack(p_group_name text, p_days integer default 7)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := trim(coalesce(p_group_name, ''));
  v_group uuid;
  v_pack uuid;
  v_expires timestamptz := now() + make_interval(days => least(greatest(coalesce(p_days, 7), 1), 14));
  v_pending integer;
  v_tokens text[] := '{}';
  t text;
  i integer;
begin
  if v_uid is null or not private.is_app_admin(v_uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(v_name) not between 1 and 80 then raise exception 'invalid_name' using errcode = '22023'; end if;

  -- One pack at a time per admin (two clicks at once cannot both pass the limits below).
  perform pg_advisory_xact_lock(hashtextextended('team_invite_pack:' || v_uid::text, 0));

  if (select count(*) from public.team_invite_packs where created_by = v_uid and created_at > now() - interval '24 hours')
     >= private.team_pack_daily_limit() then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select count(*) into v_pending from public.access_invite_links
   where created_by = v_uid and used_at is null and not revoked and expires_at > now();
  if v_pending + 7 > private.invite_link_quota() then raise exception 'quota' using errcode = 'P0001'; end if;
  if (select count(*) from public.group_members where user_id = v_uid and role = 'owner') >= 10 then
    raise exception 'too many groups' using errcode = '54000';
  end if;

  insert into public.groups (name, kind, created_by) values (v_name, 'team', v_uid) returning id into v_group;
  insert into public.group_members (group_id, user_id, role) values (v_group, v_uid, 'owner');
  insert into public.team_invite_packs (group_id, created_by, expires_at) values (v_group, v_uid, v_expires) returning id into v_pack;

  for i in 1..7 loop
    t := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
    insert into public.access_invite_links (token_hash, created_by, note, expires_at, pack_id)
    values (encode(extensions.digest(t, 'sha256'), 'hex'), v_uid, left(v_name || ' · ' || i || '/7', 200), v_expires, v_pack);
    v_tokens := v_tokens || t;
  end loop;

  return jsonb_build_object('groupId', v_group, 'packId', v_pack, 'expiresAt', v_expires, 'tokens', to_jsonb(v_tokens));
end;
$$;
revoke all on function public.create_team_invite_pack(text, integer) from public, anon;
grant execute on function public.create_team_invite_pack(text, integer) to authenticated;

-- Revokes every unused link of one of my packs (they are deleted, 20261210183000). Those who joined stay.
create or replace function public.revoke_team_invite_pack(p_pack uuid)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with r as (
    update public.access_invite_links l set revoked = true
      from public.team_invite_packs p
     where l.pack_id = p.id and p.id = p_pack and p.created_by = (select auth.uid())
       and l.used_at is null and not l.revoked and private.is_app_admin()
    returning 1
  )
  select count(*)::integer from r
$$;
revoke all on function public.revoke_team_invite_pack(uuid) from public, anon;
grant execute on function public.revoke_team_invite_pack(uuid) to authenticated;

-- 3. Joining: the account created through a pack link enters the pack's group ----------------------------------------
-- Body of 20261202170000, plus: a link binds one account only (used_by set once), then the group seat.

create or replace function public.bind_invite_link_user(p_id uuid, p_user uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_pack public.team_invite_packs;
begin
  if p_user is null then return; end if;
  update public.access_invite_links set used_by = p_user
   where id = p_id and used_at is not null and used_by is null;
  if not found then return; end if;

  select p.* into v_pack from public.team_invite_packs p
    join public.access_invite_links l on l.pack_id = p.id
   where l.id = p_id;
  if v_pack.id is null then return; end if;

  -- The 7 seats: never more players from this pack than it has seats (belt and braces: it has 7 links).
  if (select count(*) from public.access_invite_links where pack_id = v_pack.id and used_by is not null) > v_pack.seats then
    return;
  end if;
  insert into public.group_members (group_id, user_id, role) values (v_pack.group_id, p_user, 'player')
  on conflict (group_id, user_id) do nothing;
end;
$$;
revoke all on function public.bind_invite_link_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bind_invite_link_user(uuid, uuid) to service_role;

-- 4. Handing ownership over -----------------------------------------------------------------------------------------
-- The owner makes a member owner. A group has one owner (deferred trigger group_members_one_owner, 20261130120000),
-- so the caller steps down to p_my_new_role (coach, manager, analyst or player), or leaves the group ('none').
-- Analyst by default: the generator of a team pack keeps reading the team's data during the beta, without coaching
-- rights. Cyber IP1 (open, the user decides): to default to 'player' or to no seat, change the default below (and
-- DEFAULT_HANDOVER_ROLE in src/lib/collab.ts, which the app sends). created_by moves to the new owner.
-- Cyber IP2: the new owner is notified (group_ownership_received).

create or replace function public.transfer_group_ownership(p_group uuid, p_user uuid, p_my_new_role text default 'analyst')
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target public.group_members;
begin
  if v_uid is null or private.group_role(p_group, v_uid) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_my_new_role is null or p_my_new_role not in ('coach', 'manager', 'analyst', 'player', 'none') then
    raise exception 'INVALID_ROLE' using errcode = '22023';
  end if;
  if p_user is null or p_user = v_uid then raise exception 'INVALID_TARGET' using errcode = '22023'; end if;

  select * into v_target from public.group_members where group_id = p_group and user_id = p_user for update;
  if v_target.user_id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_target.role = 'owner' then raise exception 'ALREADY_OWNER' using errcode = '22023'; end if;
  if (select count(*) from public.group_members where user_id = p_user and role = 'owner') >= 10 then
    raise exception 'too many groups' using errcode = '54000';
  end if;

  -- The owner holds no extra role (check constraint); a player made owner keeps playing.
  update public.group_members set role = 'owner', staff_roles = '{}', also_plays = (role = 'player')
   where group_id = p_group and user_id = p_user;

  if p_my_new_role = 'none' then
    delete from public.group_members where group_id = p_group and user_id = v_uid;
  else
    update public.group_members set role = p_my_new_role, also_plays = false
     where group_id = p_group and user_id = v_uid;
  end if;
  update public.groups set created_by = p_user where id = p_group;

  perform private.notify(p_user, 'group_ownership_received',
    jsonb_build_object(
      'groupId', p_group,
      'groupName', (select name from public.groups where id = p_group),
      'byName', coalesce((select display_name from public.group_members where group_id = p_group and user_id = v_uid), '?'),
      'formerOwnerRole', p_my_new_role),
    '/coaching');
end;
$$;
revoke all on function public.transfer_group_ownership(uuid, uuid, text) from public, anon;
grant execute on function public.transfer_group_ownership(uuid, uuid, text) to authenticated;

-- 5. The notification type (Cyber IP2) ---------------------------------------------------------------------------------
-- Added to the constraint as it stands, without restating the list: other unapplied migrations may add their own types.
do $nt$
declare
  d text;
begin
  select pg_get_constraintdef(oid) into d from pg_constraint
   where conname = 'notifications_type_check' and conrelid = 'public.notifications'::regclass;
  if d is not null and position('''group_ownership_received''' in d) = 0 then
    execute 'alter table public.notifications drop constraint notifications_type_check';
    execute 'alter table public.notifications add constraint notifications_type_check '
      || replace(d, '])', ', ''group_ownership_received''::text])');
  end if;
end
$nt$;

-- 6. What the players are told (Cyber IP1, decided 10/12: the generator stays analyst) -------------------------------
-- The pack groups I am in whose creator is still there with staff access (any role but player), so the app can say
-- that the creator keeps staff access during the beta. Members only; it names what the members already see (the
-- creator's name and role in the group).
create or replace function public.my_team_pack_groups()
returns table (group_id uuid, group_name text, creator_id uuid, creator_name text, creator_role text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (p.group_id) p.group_id, g.name, p.created_by, c.display_name, c.role
    from public.team_invite_packs p
    join public.groups g on g.id = p.group_id
    join public.group_members me on me.group_id = p.group_id and me.user_id = (select auth.uid())
    join public.group_members c on c.group_id = p.group_id and c.user_id = p.created_by
   where p.created_by <> (select auth.uid()) and c.role <> 'player'
   order by p.group_id, p.created_at
$$;
revoke all on function public.my_team_pack_groups() from public, anon;
grant execute on function public.my_team_pack_groups() to authenticated;

-- 7. The site tells before the account exists (Cyber IP1, Chief 10/12) -------------------------------------------------
-- For the site's /invite page (publishable key, through the Worker): one boolean, true only for a link that is still
-- usable AND belongs to a team pack. Nothing about the group or its creator; an unknown, malformed, revoked, used or
-- expired link answers false, as does a plain link (fail closed, no way to tell those cases apart).
create or replace function public.invite_link_is_team(p_token_hash text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select l.pack_id is not null
      from public.access_invite_links l
     where p_token_hash ~ '^[0-9a-f]{64}$' and l.token_hash = p_token_hash
       and not l.revoked and l.used_at is null and l.expires_at > now()
  ), false)
$$;
revoke all on function public.invite_link_is_team(text) from public;
grant execute on function public.invite_link_is_team(text) to anon, authenticated;
