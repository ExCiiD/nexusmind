-- 11/12/2026 (DECISIONS 10/12, « Annule » + « générateur d'invitation de groupe »). NOT APPLIED: Cyber review, then
-- the user's go. Rollback: supabase/rollback/20261211100000_rollback.sql. Tests: scripts/test-group-invite-links.mjs.
--
-- 1. The team pack (20261210183100) is withdrawn:
--    - its creator no longer keeps a seat by default: the creator of a pack who is in its group without being the
--      owner (the hand-over left them « analyst » by default) leaves it. The rows removed are kept in
--      private.pack_creator_seats_removed so the rollback can put them back. A creator who is still the owner stays
--      (a group always has one owner): they hand over and choose « Quitter le groupe » from Groupes;
--    - the pack links not used yet are revoked (the trigger of 20261210183000 deletes them); those who joined stay;
--    - create_team_invite_pack, revoke_team_invite_pack, my_team_pack_groups and invite_link_is_team are dropped
--      (no more notice about the creator: join screen, group card, /invite page). The pack table and the pack_id
--      column stay, as history, until a later clean-up;
--    - transfer_group_ownership has no default role any more: the owner says what they become (or 'none').
-- 2. One invite link per NEW team, made by an app admin only (DECISIONS 10/12, last line): each person who signs up
--    with it picks a role (coach, starter, sub, manager, analyst), capped at 7 players and 3 staff, the first coach
--    owns the group. See section 2. Only sha256(token) is stored; the token is shown once.
-- Every definer function pins search_path = ''. Re-runnable.

-- 1. The team pack is withdrawn ----------------------------------------------------------------------------------------

create table if not exists private.pack_creator_seats_removed (
  group_id    uuid not null,
  user_id     uuid not null,
  row_data    jsonb not null,
  removed_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);
revoke all on private.pack_creator_seats_removed from public, anon, authenticated;

with seats as (
  select m.* from public.group_members m
    join public.team_invite_packs p on p.group_id = m.group_id and p.created_by = m.user_id
   where m.role <> 'owner'
)
insert into private.pack_creator_seats_removed (group_id, user_id, row_data)
select s.group_id, s.user_id, to_jsonb(s) from seats s
on conflict (group_id, user_id) do nothing;

delete from public.group_members m
 using private.pack_creator_seats_removed r
 where m.group_id = r.group_id and m.user_id = r.user_id and m.role <> 'owner';

update public.access_invite_links set revoked = true where pack_id is not null and used_at is null and not revoked;

drop function if exists public.invite_link_is_team(text);
drop function if exists public.my_team_pack_groups();
drop function if exists public.revoke_team_invite_pack(uuid);
drop function if exists public.create_team_invite_pack(text, integer);
drop function if exists private.team_pack_daily_limit();

-- (bind_invite_link_user: section 2, a single link binds its account and records its beta access; no group seat.)

-- Hand-over without a default role (a default cannot be removed by create or replace). The former owner's name is
-- read before they may leave (it was read after, so a « Quitter le groupe » hand-over said « ? »).
drop function if exists public.transfer_group_ownership(uuid, uuid, text);
create function public.transfer_group_ownership(p_group uuid, p_user uuid, p_my_new_role text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target public.group_members;
  v_by text;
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
  v_by := coalesce((select display_name from public.group_members where group_id = p_group and user_id = v_uid), '?');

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
    jsonb_build_object('groupId', p_group, 'groupName', (select name from public.groups where id = p_group),
                       'byName', v_by, 'formerOwnerRole', p_my_new_role),
    '/coaching');
end;
$$;
revoke all on function public.transfer_group_ownership(uuid, uuid, text) from public, anon;
grant execute on function public.transfer_group_ownership(uuid, uuid, text) to authenticated;

-- 2. The team invite link -------------------------------------------------------------------------------------------
-- DECISIONS 10/12 (last line, replaces the « 10 personnes » owner link of the same day):
--   - only an app admin (app_admins, with an aal2 session as for DevAdmin) creates a link, and only for a NEW, EMPTY
--     team: the function creates the group itself, without any member. The admin is never a member;
--   - whoever signs up with it (e-mail + password, the site's /invite page and redeem-invite-link, no beta access code)
--     picks a role: coach, starter (joueur titulaire), sub, manager, analyst;
--   - caps per team: 7 players (starters + subs, of whom 5 starters at most: the LoL line-up) and 3 staff (coach +
--     manager + analyst, any mix). A full role is refused (the page greys it out, « complet »). Seats are counted under
--     the link's row lock: two sign-ups at once cannot both take the last seat;
--   - owner: the first coach to confirm. Until a coach has joined, the group still needs someone able to run it, so
--     the first to confirm holds it provisionally, and it moves automatically to a better-ranked arrival (coach, then
--     manager, then analyst, then a player): a coach arriving later always takes it. The person who hands it back
--     returns to the role they picked. Each automatic move notifies the new owner (group_ownership_received). Once
--     the owner hands it over themself (transfer_group_ownership, to any member), nothing moves automatically again;
--   - group owners and managers no longer generate links (the 20261211 draft's create_group_invite_link is gone).
-- Kept from Cyber 11/12 (AUDIT_SECURITE.md, GI1-GI3):
--   GI1  an account made from a link cannot make links (admins only) and gets no beta access record; a global cap of
--        seats claimed per 24 h, all teams together; an admin opens at most 10 links per 24 h.
--   GI2  the account is created unconfirmed; its seat binds (group_members) only once the address is confirmed (the
--        e-mail code, trigger on auth.users), at most 24 h after the claim.
--   GI3  a reserved seat counts 10 minutes (the function died), an unconfirmed one 24 h, then it is free again.
--   The unconfirmed accounts are deleted after 24 h by 20261211100200 (OFF until 20261211100300).

/** Seats of a team link: players (starters + subs), starters among them, staff (coach + manager + analyst). */
create or replace function private.team_link_cap(p_kind text) returns integer language sql immutable set search_path = ''
as $$ select case p_kind when 'players' then 7 when 'starters' then 5 when 'staff' then 3 end $$;
/** Links an admin may open in 24 h. */
create or replace function private.team_link_daily_limit() returns integer language sql immutable set search_path = '' as $$ select 10 $$;
/** GI1: seats claimed through team links in 24 h, every team together. */
create or replace function private.group_link_global_daily_seats() returns integer language sql immutable set search_path = '' as $$ select 50 $$;
revoke all on function private.team_link_cap(text) from public, anon, authenticated;
revoke all on function private.team_link_daily_limit() from public, anon, authenticated;
revoke all on function private.group_link_global_daily_seats() from public, anon, authenticated;

-- GI1: who came in through the beta gate. Every account that exists when this runs did (public sign-ups are off; the
-- only ways in were an access code or a single invite link); from now on redeem-invite and redeem-invite-link (single
-- link) add the new account, a team link never does.
create table if not exists private.beta_access (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  source      text not null check (source in ('existing', 'access_code', 'invite_link', 'admin')),
  granted_at  timestamptz not null default now()
);
revoke all on private.beta_access from public, anon, authenticated;

create or replace function private.has_beta_access(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.beta_access where user_id = p_user) or private.is_app_admin(p_user) $$;
revoke all on function private.has_beta_access(uuid) from public, anon, authenticated;

-- redeem-invite (access code) records the account it created.
create or replace function public.grant_beta_access(p_user uuid, p_source text)
returns void language sql volatile security definer set search_path = ''
as $$
  insert into private.beta_access (user_id, source)
  select p_user, p_source where p_source in ('access_code', 'invite_link', 'admin') and p_user is not null
  on conflict (user_id) do nothing
$$;
revoke all on function public.grant_beta_access(uuid, text) from public, anon, authenticated;
grant execute on function public.grant_beta_access(uuid, text) to service_role;

-- The single invite link binds its account, which came in through the beta gate.
create or replace function public.bind_invite_link_user(p_id uuid, p_user uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.access_invite_links set used_by = p_user where id = p_id and used_at is not null and used_by is null;
  if found then perform public.grant_beta_access(p_user, 'invite_link'); end if;
end;
$$;
revoke all on function public.bind_invite_link_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bind_invite_link_user(uuid, uuid) to service_role;

-- One row per team: the current link (revoked_at set once revoked; the hash stays so the page can say « revoked »). auto_owner: the owner the link set, who may still
-- be replaced automatically (see above); a hand-over by hand makes the group's owner differ from it, which stops it.
create table if not exists public.group_invite_links (
  group_id     uuid primary key references public.groups (id) on delete cascade,
  token_hash   text unique check (token_hash is null or token_hash ~ '^[0-9a-f]{64}$'),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  auto_owner   uuid references auth.users (id) on delete set null
);
-- One row per seat, with the role picked: reserved (user_id null, while the account is created), then pending (the
-- account exists, its address not confirmed yet), then joined (joined_at set: in the group).
create table if not exists public.group_invite_link_joins (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  user_id     uuid references auth.users (id) on delete set null,
  role        text not null check (role in ('coach', 'starter', 'sub', 'manager', 'analyst')),
  claimed_at  timestamptz not null default now(),
  joined_at   timestamptz
);
create index if not exists group_invite_link_joins_group_idx on public.group_invite_link_joins (group_id);
create index if not exists group_invite_link_joins_user_idx on public.group_invite_link_joins (user_id) where joined_at is null;
create index if not exists group_invite_link_joins_claimed_idx on public.group_invite_link_joins (claimed_at);
create index if not exists group_invite_links_created_by_idx on public.group_invite_links (created_by, created_at);
alter table public.group_invite_links enable row level security;
alter table public.group_invite_link_joins enable row level security;
-- No policy: everything goes through the functions below (the hash is never readable).
revoke all on public.group_invite_links from anon, authenticated;
revoke all on public.group_invite_link_joins from anon, authenticated;

-- GI1: every account already there came in through the beta gate (not the team-link ones, on a re-run).
insert into private.beta_access (user_id, source)
select u.id, 'existing' from auth.users u
 where not exists (select 1 from public.group_invite_link_joins j where j.user_id = u.id)
on conflict (user_id) do nothing;

-- The owner-made link of the first draft of this migration (never applied in production).
drop function if exists public.create_group_invite_link(uuid, integer);
drop function if exists public.revoke_group_invite_link(uuid);
drop function if exists public.group_invite_link_info(uuid);
drop function if exists private.can_manage_group_link(uuid);
drop function if exists public.claim_group_invite_link(text);
drop function if exists public.bind_group_invite_link_user(uuid, uuid);
drop function if exists private.group_link_places();
drop function if exists private.group_link_daily_limit();

/** GI3: a seat that still counts: joined, reserved for less than 10 minutes, or pending for less than 24 hours. */
create or replace function private.group_seat_live(j public.group_invite_link_joins)
returns boolean language sql stable set search_path = ''
as $$
  select j.joined_at is not null
      or (j.user_id is null and j.claimed_at > now() - interval '10 minutes')
      or (j.user_id is not null and j.claimed_at > now() - interval '24 hours')
$$;
revoke all on function private.group_seat_live(public.group_invite_link_joins) from public, anon, authenticated;

/** Live seats of a team, per role. */
create or replace function private.team_link_seats(p_group uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'coach',   count(*) filter (where j.role = 'coach'),
    'starter', count(*) filter (where j.role = 'starter'),
    'sub',     count(*) filter (where j.role = 'sub'),
    'manager', count(*) filter (where j.role = 'manager'),
    'analyst', count(*) filter (where j.role = 'analyst'))
  from public.group_invite_link_joins j where j.group_id = p_group and private.group_seat_live(j)
$$;
revoke all on function private.team_link_seats(uuid) from public, anon, authenticated;

/** The roles that are full, from a per-role count: starter (5 starters or 7 players), sub (7 players), staff (3). */
create or replace function private.team_link_full(p_seats jsonb)
returns jsonb language sql immutable set search_path = ''
as $$
  with c as (
    select (p_seats ->> 'starter')::int + (p_seats ->> 'sub')::int as players,
           (p_seats ->> 'starter')::int as starters,
           (p_seats ->> 'coach')::int + (p_seats ->> 'manager')::int + (p_seats ->> 'analyst')::int as staff
  )
  select jsonb_build_object(
    'coach',   c.staff >= private.team_link_cap('staff'),
    'manager', c.staff >= private.team_link_cap('staff'),
    'analyst', c.staff >= private.team_link_cap('staff'),
    'starter', c.players >= private.team_link_cap('players') or c.starters >= private.team_link_cap('starters'),
    'sub',     c.players >= private.team_link_cap('players'))
  from c
$$;
revoke all on function private.team_link_full(jsonb) from public, anon, authenticated;

/** An app admin with a verified second factor (aal2), as for the DevAdmin view. */
create or replace function private.team_link_admin_ok()
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
     and private.is_app_admin((select auth.uid()))
     and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;
revoke all on function private.team_link_admin_ok() from public, anon, authenticated;

create or replace function private.team_link_new_token(p_group uuid, p_days integer)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare
  t text;
begin
  if (select count(*) from public.group_invite_links
       where created_by = (select auth.uid()) and created_at > now() - interval '24 hours') >= private.team_link_daily_limit() then
    raise exception 'TEAM_LINK_RATE_LIMITED' using errcode = 'P0001';
  end if;
  t := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.group_invite_links (group_id, token_hash, created_by, created_at, expires_at, revoked_at)
  values (p_group, encode(extensions.digest(t, 'sha256'), 'hex'), (select auth.uid()), now(),
          now() + make_interval(days => least(greatest(coalesce(p_days, 7), 3), 7)), null)
  on conflict (group_id) do update set
    token_hash = excluded.token_hash, created_by = excluded.created_by, created_at = excluded.created_at,
    expires_at = excluded.expires_at, revoked_at = null;
  return t;
end;
$$;
revoke all on function private.team_link_new_token(uuid, integer) from public, anon, authenticated;

-- A new, empty team and its link. The token is returned once: { groupId, token }.
create or replace function public.admin_create_team_link(p_name text, p_days integer default 7)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_group uuid;
begin
  if not private.team_link_admin_ok() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 40 then raise exception 'INVALID_NAME' using errcode = '22023'; end if;
  -- created_by is the admin until the team has an owner (then the owner, as a hand-over does). No member row.
  insert into public.groups (name, kind, created_by) values (v_name, 'team', (select auth.uid())) returning id into v_group;
  return jsonb_build_object('groupId', v_group, 'token', private.team_link_new_token(v_group, p_days));
end;
$$;
revoke all on function public.admin_create_team_link(text, integer) from public, anon;
grant execute on function public.admin_create_team_link(text, integer) to authenticated;

-- A new link for a team made this way (the old one stops working; seats already taken stay taken).
create or replace function public.admin_renew_team_link(p_group uuid, p_days integer default 7)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.team_link_admin_ok() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from public.group_invite_links where group_id = p_group for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  return private.team_link_new_token(p_group, p_days);
end;
$$;
revoke all on function public.admin_renew_team_link(uuid, integer) from public, anon;
grant execute on function public.admin_renew_team_link(uuid, integer) to authenticated;

create or replace function public.admin_revoke_team_link(p_group uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.team_link_admin_ok() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.group_invite_links set revoked_at = now()
   where group_id = p_group and revoked_at is null;
  return found;
end;
$$;
revoke all on function public.admin_revoke_team_link(uuid) from public, anon;
grant execute on function public.admin_revoke_team_link(uuid) to authenticated;

-- The admin's list: each team made by a link, its link's state, the seats per role (joined, waiting for a
-- confirmation), the caps, and (Cyber TA1) its members: display name, the role picked on the link, the roles held,
-- who owns it. Never an e-mail. A waiting seat has no member row yet: it shows in the counts only.
create or replace function public.admin_team_links()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.team_link_admin_ok() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'groupId', l.group_id,
      'name', g.name,
      'active', l.revoked_at is null and l.expires_at > now(),
      'revoked', l.revoked_at is not null,
      'expiresAt', l.expires_at,
      'createdAt', l.created_at,
      'hasOwner', exists (select 1 from public.group_members m where m.group_id = l.group_id and m.role = 'owner'),
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'userId', m.user_id, 'name', m.display_name, 'roles', to_jsonb(m.roles), 'isOwner', m.role = 'owner',
                 'picked', (select k.role from public.group_invite_link_joins k
                             where k.group_id = m.group_id and k.user_id = m.user_id and k.joined_at is not null
                             order by k.joined_at limit 1))
               order by (m.role = 'owner') desc, m.joined_at)
          from public.group_members m where m.group_id = l.group_id), '[]'::jsonb),
      'joined', (select jsonb_build_object(
                   'coach', count(*) filter (where j.role = 'coach'), 'starter', count(*) filter (where j.role = 'starter'),
                   'sub', count(*) filter (where j.role = 'sub'), 'manager', count(*) filter (where j.role = 'manager'),
                   'analyst', count(*) filter (where j.role = 'analyst'))
                 from public.group_invite_link_joins j where j.group_id = l.group_id and j.joined_at is not null),
      'pending', (select jsonb_build_object(
                   'coach', count(*) filter (where j.role = 'coach'), 'starter', count(*) filter (where j.role = 'starter'),
                   'sub', count(*) filter (where j.role = 'sub'), 'manager', count(*) filter (where j.role = 'manager'),
                   'analyst', count(*) filter (where j.role = 'analyst'))
                 from public.group_invite_link_joins j where j.group_id = l.group_id and j.joined_at is null and private.group_seat_live(j)),
      'caps', jsonb_build_object('players', private.team_link_cap('players'), 'starters', private.team_link_cap('starters'),
                                 'staff', private.team_link_cap('staff')))
      order by l.created_at desc)
    from public.group_invite_links l join public.groups g on g.id = l.group_id), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_team_links() from public, anon;
grant execute on function public.admin_team_links() to authenticated;

-- Cyber TA1: the admin takes back control of a team made by a link (its owner was taken by a false « coach », or a
-- seat by the wrong person). Two functions, admin with aal2 only, each one logged (12 months, like the DevAdmin log):
--   - admin_team_link_set_owner: a member of the team becomes its owner; the former owner goes back to the role they
--     picked on the link (player « sub » if they came another way). Automatic moves stop (auto_owner cleared);
--   - admin_team_link_remove_seat: a member (never the owner: set another one first) leaves the team, and their seat
--     is freed; or a seat still waiting for its confirmation is dropped.
-- The member rows change with no signed-in caller (the Cyber B1 rule lets only the owner move a staff seat; the admin
-- is not the owner): the request's identity is cleared for these updates only, then put back, inside the function.
create table if not exists private.team_link_admin_log (
  id          bigint generated always as identity primary key,
  admin_id    uuid,
  group_id    uuid,
  action      text not null check (action in ('set_owner', 'remove_seat')),
  target_user uuid,
  created_at  timestamptz not null default now()
);
revoke all on private.team_link_admin_log from public, anon, authenticated;

create or replace function private.team_link_admin_log_write(p_group uuid, p_action text, p_target uuid)
returns void language sql volatile security definer set search_path = ''
as $$
  delete from private.team_link_admin_log where created_at < now() - interval '12 months';
  insert into private.team_link_admin_log (admin_id, group_id, action, target_user) values ((select auth.uid()), p_group, p_action, p_target);
$$;
revoke all on function private.team_link_admin_log_write(uuid, text, uuid) from public, anon, authenticated;

/** The role a member picked on the team's link (null if they came another way). */
create or replace function private.team_link_picked(p_group uuid, p_user uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select k.role from public.group_invite_link_joins k
   where k.group_id = p_group and k.user_id = p_user and k.joined_at is not null order by k.joined_at limit 1
$$;
revoke all on function private.team_link_picked(uuid, uuid) from public, anon, authenticated;

create or replace function public.admin_team_link_set_owner(p_group uuid, p_user uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_claims text := current_setting('request.jwt.claims', true);
begin
  if not private.team_link_admin_ok() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from public.group_invite_links where group_id = p_group for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = p_user) then
    raise exception 'NOT_A_MEMBER' using errcode = 'P0002';
  end if;
  select user_id into v_owner from public.group_members where group_id = p_group and role = 'owner' limit 1;
  if v_owner = p_user then return; end if;
  if (select count(*) from public.group_members where user_id = p_user and role = 'owner') >= 10 then
    raise exception 'too many groups' using errcode = '54000';
  end if;
  perform private.team_link_admin_log_write(p_group, 'set_owner', p_user);
  -- First write with the admin's identity: an open DevAdmin view (read-only) refuses it here (devadmin_guard).
  update public.group_invite_links set auto_owner = null where group_id = p_group;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  if v_owner is not null then
    update public.group_members set roles = private.team_link_member_roles(coalesce(private.team_link_picked(p_group, v_owner), 'sub'), false)
     where group_id = p_group and user_id = v_owner;
  end if;
  update public.group_members set roles = private.team_link_member_roles(coalesce(private.team_link_picked(p_group, p_user), 'sub'), true)
   where group_id = p_group and user_id = p_user;
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  update public.groups set created_by = p_user where id = p_group;
  perform private.notify(p_user, 'group_ownership_received',
    jsonb_build_object('groupId', p_group, 'groupName', (select name from public.groups where id = p_group),
                       'byName', 'Ascend', 'formerOwnerRole', coalesce(private.team_link_picked(p_group, v_owner), 'none')),
    '/coaching');
end;
$$;
revoke all on function public.admin_team_link_set_owner(uuid, uuid) from public, anon;
grant execute on function public.admin_team_link_set_owner(uuid, uuid) to authenticated;

create or replace function public.admin_team_link_remove_seat(p_group uuid, p_user uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.team_link_admin_ok() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from public.group_invite_links where group_id = p_group for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if exists (select 1 from public.group_members where group_id = p_group and user_id = p_user and role = 'owner') then
    raise exception 'OWNER_FIXED' using errcode = '22023';
  end if;
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = p_user)
     and not exists (select 1 from public.group_invite_link_joins where group_id = p_group and user_id = p_user) then
    raise exception 'NOT_A_MEMBER' using errcode = 'P0002';
  end if;
  perform private.team_link_admin_log_write(p_group, 'remove_seat', p_user);
  delete from public.group_members where group_id = p_group and user_id = p_user;
  delete from public.group_invite_link_joins where group_id = p_group and user_id = p_user;
end;
$$;
revoke all on function public.admin_team_link_remove_seat(uuid, uuid) from public, anon;
grant execute on function public.admin_team_link_remove_seat(uuid, uuid) to authenticated;

-- Cyber TA3: a member who leaves a team (or is removed) while its link is still usable frees their seat, so the team
-- can complete itself through the link. Once the link is revoked or expired, the seat rows stay as history.
create or replace function private.team_link_free_seat_on_leave()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.group_invite_link_joins j
   using public.group_invite_links l
   where j.group_id = old.group_id and j.user_id = old.user_id and j.joined_at is not null
     and l.group_id = j.group_id and l.token_hash is not null and l.revoked_at is null and l.expires_at > now();
  return old;
end;
$$;
revoke all on function private.team_link_free_seat_on_leave() from public, anon, authenticated;
drop trigger if exists team_link_free_seat_on_leave on public.group_members;
create trigger team_link_free_seat_on_leave after delete on public.group_members
  for each row execute function private.team_link_free_seat_on_leave();

-- What the /invite page may know of a usable team link: which roles are full. Nothing else (no name, no count).
-- Null for anything that is not a usable team link.
create or replace function public.team_invite_link_roles(p_token_hash text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.team_link_full(private.team_link_seats(l.group_id))
    from public.group_invite_links l
   where p_token_hash ~ '^[0-9a-f]{64}$' and l.token_hash = p_token_hash and l.revoked_at is null and l.expires_at > now()
$$;
revoke all on function public.team_invite_link_roles(text) from public;
grant execute on function public.team_invite_link_roles(text) to anon, authenticated, service_role;

-- redeem-invite-link (service role): takes one seat of the role picked, atomically: the link's row is locked, the
-- live seats counted per role under the lock, the global cap under a transaction lock. Stale reservations are deleted
-- first (GI3). Null when the link is unknown, revoked or expired, the role is full or unknown, or the day's global cap
-- is reached (fail closed).
create or replace function public.claim_group_invite_link(p_token_hash text, p_role text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.group_invite_links;
  v_join uuid;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return null; end if;
  if p_role is null or p_role not in ('coach', 'starter', 'sub', 'manager', 'analyst') then return null; end if;
  -- Only reservations that never got an account: an unconfirmed account's row stays (it no longer counts after 24 h)
  -- so that 20261211100200 can find and delete that account.
  delete from public.group_invite_link_joins j where j.joined_at is null and j.user_id is null and not private.group_seat_live(j);
  select * into v_row from public.group_invite_links
   where token_hash = p_token_hash and revoked_at is null and expires_at > now() for update;
  if v_row.group_id is null then return null; end if;
  if (private.team_link_full(private.team_link_seats(v_row.group_id)) ->> p_role)::boolean then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('group_link_global_seats', 0));
  if (select count(*) from public.group_invite_link_joins where claimed_at > now() - interval '24 hours')
     >= private.group_link_global_daily_seats() then
    return null;
  end if;
  insert into public.group_invite_link_joins (group_id, role) values (v_row.group_id, p_role) returning id into v_join;
  return v_join;
end;
$$;
revoke all on function public.claim_group_invite_link(text, text) from public, anon, authenticated;
grant execute on function public.claim_group_invite_link(text, text) to service_role;

-- The account could not be created after the claim: the seat is free again.
create or replace function public.release_group_invite_link(p_join uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$ delete from public.group_invite_link_joins where id = p_join and user_id is null $$;
revoke all on function public.release_group_invite_link(uuid) from public, anon, authenticated;
grant execute on function public.release_group_invite_link(uuid) to service_role;

-- GI2: the account is created (unconfirmed): the seat waits for its confirmation, at most 24 h after the claim.
create or replace function public.reserve_group_invite_link_user(p_join uuid, p_user uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.group_invite_link_joins set user_id = p_user
   where id = p_join and user_id is null and joined_at is null and p_user is not null
$$;
revoke all on function public.reserve_group_invite_link_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_group_invite_link_user(uuid, uuid) to service_role;

/** Rank for the provisional owner: a lower rank takes the group from a higher one. */
create or replace function private.team_link_owner_rank(p_role text)
returns integer language sql immutable set search_path = ''
as $$ select case p_role when 'coach' then 1 when 'manager' then 2 when 'analyst' then 3 else 4 end $$;
revoke all on function private.team_link_owner_rank(text) from public, anon, authenticated;

/** The roles a seat gives in group_members (roster_roles): the role picked, with 'owner' first if they hold it. A
 *  staff owner holds 'owner' alone (the owner holds every staff right), a player owner keeps starter or sub. */
create or replace function private.team_link_member_roles(p_role text, p_owner boolean)
returns text[] language sql immutable set search_path = ''
as $$
  select case
    when not p_owner then array[p_role]
    when p_role in ('starter', 'sub') then array['owner', p_role]
    else array['owner']
  end
$$;
revoke all on function private.team_link_member_roles(text, boolean) from public, anon, authenticated;

-- GI2: the address confirmed (the e-mail code entered), the waiting seat binds: in the group with the role picked,
-- then the owner rule above. A seat past its 24 h does not bind (the account stays, without the group).
create or replace function private.group_link_bind_on_confirm()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  j public.group_invite_link_joins;
  v_link public.group_invite_links;
  v_owner uuid;
  v_owner_role text;
  v_take boolean;
begin
  if new.email_confirmed_at is null or old.email_confirmed_at is not null then return new; end if;
  for j in select * from public.group_invite_link_joins
            where user_id = new.id and joined_at is null and claimed_at > now() - interval '24 hours' for update loop
    update public.group_invite_link_joins set joined_at = now() where id = j.id;
    continue when not exists (select 1 from public.groups g where g.id = j.group_id);
    select * into v_link from public.group_invite_links where group_id = j.group_id for update;
    select m.user_id into v_owner from public.group_members m where m.group_id = j.group_id and m.role = 'owner' limit 1;
    v_owner_role := (select k.role from public.group_invite_link_joins k
                      where k.group_id = j.group_id and k.user_id = v_owner and k.joined_at is not null
                      order by k.joined_at limit 1);
    -- Takes the group: nobody holds it yet, or the provisional owner the link set (never handed over by hand) has a
    -- worse rank. Not past the 10 groups a person may own.
    v_take := (v_owner is null
               or (v_owner = v_link.auto_owner and v_owner_role is not null
                   and private.team_link_owner_rank(j.role) < private.team_link_owner_rank(v_owner_role)))
              and (select count(*) from public.group_members where user_id = new.id and role = 'owner') < 10;
    if v_take and v_owner is not null then
      update public.group_members set roles = private.team_link_member_roles(v_owner_role, false)
       where group_id = j.group_id and user_id = v_owner;
    end if;
    insert into public.group_members (group_id, user_id, role, roles)
    values (j.group_id, new.id, private.roster_seat(private.team_link_member_roles(j.role, v_take)),
            private.team_link_member_roles(j.role, v_take))
    on conflict (group_id, user_id) do nothing;
    if v_take and found then
      update public.group_invite_links set auto_owner = new.id where group_id = j.group_id;
      update public.groups set created_by = new.id where id = j.group_id;
      perform private.notify(new.id, 'group_ownership_received',
        jsonb_build_object('groupId', j.group_id, 'groupName', (select name from public.groups where id = j.group_id),
                           'byName', 'Ascend', 'formerOwnerRole', coalesce(v_owner_role, 'none'), 'automatic', true),
        '/coaching');
    elsif v_take and v_owner is not null then
      -- Already a member somehow (nothing inserted): the former owner gets the group back.
      update public.group_members set roles = private.team_link_member_roles(v_owner_role, true)
       where group_id = j.group_id and user_id = v_owner;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.group_link_bind_on_confirm() from public, anon, authenticated;
drop trigger if exists group_link_bind_on_confirm on auth.users;
create trigger group_link_bind_on_confirm after update of email_confirmed_at on auth.users
  for each row execute function private.group_link_bind_on_confirm();

-- The site's /invite page reads the status of ONE link (body of 20261202170000, plus team links). 11/12 (audit beta.2):
-- one status per state of the page: valid, used (a single link), full (a team link, every role full), expired,
-- revoked (either kind), invalid (unknown or malformed). The rollback puts back the old body (revoked read 'invalid').
-- Nothing else about the link or its team.
create or replace function public.invite_link_status(p_token_hash text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then 'invalid'
    else coalesce(
      (select case
         when l.revoked then 'revoked'
         when l.used_at is not null then 'used'
         when l.expires_at <= now() then 'expired'
         else 'valid'
       end
       from public.access_invite_links l where l.token_hash = p_token_hash),
      (select case
         when g.revoked_at is not null then 'revoked'
         when g.expires_at <= now() then 'expired'
         when not exists (select 1 from jsonb_each_text(private.team_link_full(private.team_link_seats(g.group_id))) f
                           where f.value = 'false') then 'full'
         else 'valid'
       end
       from public.group_invite_links g where g.token_hash = p_token_hash),
      'invalid')
  end
$$;
revoke all on function public.invite_link_status(text) from public;
grant execute on function public.invite_link_status(text) to anon, authenticated;
