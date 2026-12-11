-- Rollback of 20261212100100_team_link_caps_v2.sql. Re-runnable. Run it BEFORE the rollback of 20261212100000.
-- The team link gets back the bodies of 20261211100000: its own seats per role, 7 players (5 starters) and 3 staff,
-- the claim without the group's lock, the binding without its GROUP_FULL block, the former owner moved first by
-- admin_team_link_set_owner, admin_team_links without subs, counts, full and overLimit.
-- Kept: a coach who became owner through the link while this ran keeps the coach label (owner + coach), a display
-- label allowed since 20261202130000 that gives no right. Nothing else to undo (no table, no column).
begin;
create or replace function private.team_link_cap(p_kind text) returns integer language sql immutable set search_path = ''
as $$ select case p_kind when 'players' then 7 when 'starters' then 5 when 'staff' then 3 end $$;
revoke all on function private.team_link_cap(text) from public, anon, authenticated;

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

-- The sync trigger of 20261202130000 (without the GC4 flag).
create or replace function private.group_members_sync_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_plays boolean;
  v_new_plays boolean;
  v_roster text[];
  v_base text[];
begin
  if tg_op = 'INSERT' and cardinality(new.roles) = 0
     or tg_op = 'UPDATE' and new.roles is not distinct from old.roles
        and (new.role, new.staff_roles, new.lineup, new.also_plays) is distinct from (old.role, old.staff_roles, old.lineup, old.also_plays) then
    -- An older write (or an insert without roles): the roles follow the older columns.
    v_new_plays := new.role = 'player' or (new.role = 'owner' and new.also_plays);
    v_old_plays := tg_op = 'UPDATE' and (old.role = 'player' or (old.role = 'owner' and old.also_plays));
    v_base := case when new.role = 'player' then '{}'::text[] else array[new.role] end
           || case when new.role = 'owner' then '{}'::text[] else coalesce(new.staff_roles, '{}') end
           -- 02/12: an owner who stays owner keeps their display labels (they are not in staff_roles).
           || case when tg_op = 'UPDATE' and new.role = 'owner' and old.role = 'owner'
                   then coalesce((select array_agg(r) from unnest(old.roles) as r where r = any(array['coach', 'manager', 'analyst'])), '{}')
                   else '{}'::text[] end;
    if tg_op = 'UPDATE' and v_old_plays and not v_new_plays then
      -- Stopped playing (main role changed, or the owner no longer plays): out of the roster.
      v_roster := '{}';
    else
      v_roster := case when new.lineup is null then '{}'::text[] else array[new.lineup] end
               || case when tg_op = 'UPDATE' and v_new_plays and 'tryout' = any(old.roles) then array['tryout'] else '{}'::text[] end;
      if v_new_plays and cardinality(v_roster) = 0 then
        if tg_op = 'UPDATE' and v_old_plays then
          -- Their starter or sub place was cleared: they stop playing, unless that was their only role.
          if cardinality(v_base) = 0 then
            raise exception 'NO_ROLE' using errcode = '23514';
          end if;
        else
          -- Joined, or started playing: on the bench.
          v_roster := array['sub'];
        end if;
      end if;
    end if;
    new.roles := private.roster_roles_canonical(v_base || v_roster);
  else
    new.roles := private.roster_roles_canonical(new.roles);
  end if;

  if cardinality(new.roles) = 0 then
    raise exception 'NO_ROLE' using errcode = '23514';
  end if;
  -- The older columns, always from the roles. The owner's staff_roles stay empty: their labels give no right.
  new.role := private.roster_seat(new.roles);
  new.staff_roles := case when new.role = 'owner' then '{}'::text[] else
    coalesce((select array_agg(r order by array_position(array['coach', 'manager', 'analyst'], r))
              from unnest(new.roles) as r where r = any(array['coach', 'manager', 'analyst']) and r <> new.role), '{}') end;
  new.lineup := case when 'starter' = any(new.roles) then 'starter' when 'sub' = any(new.roles) then 'sub' end;
  new.also_plays := new.role = 'owner' and private.roster_roles_plays(new.roles);

  -- Cyber B1: for a staff member or the owner, moving between "plays" and "does not play" changes who reads the
  -- shared wellbeing (#39). Only the group's owner decides it, whatever the path.
  if tg_op = 'UPDATE'
     and (new.role, new.also_plays) is distinct from (old.role, old.also_plays)
     and (old.roles && array['owner', 'coach', 'manager', 'analyst'] or new.roles && array['owner', 'coach', 'manager', 'analyst'])
     and (select auth.uid()) is not null
     and private.group_role(new.group_id, (select auth.uid())) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.group_members_sync_roles() from public, anon, authenticated;

-- GC3 (option a): the purge of 20261211100200 gets its own body back (unconfirmed accounts only).
create or replace function private.purge_unconfirmed_group_link_accounts(p_now timestamptz default now())
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_ids from private.group_link_unconfirmed_accounts(p_now) as id;
  if cardinality(v_ids) = 0 then return 0; end if;
  delete from public.group_invite_link_joins where user_id = any(v_ids) and joined_at is null;
  delete from auth.users where id = any(v_ids) and email_confirmed_at is null;
  return cardinality(v_ids);
end;
$$;
revoke all on function private.purge_unconfirmed_group_link_accounts(timestamptz) from public, anon, authenticated;
drop function if exists private.group_link_refused_accounts(timestamptz);

-- GC3: the record of the seats refused at the confirmation goes (those accounts stay, without a group).
drop table if exists private.group_link_refused;
commit;
