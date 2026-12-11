-- 12/12/2026, lot 1 of docs/notes/SPEC_STRUCTURES_11-12.md (DECISIONS 11/12 « Taille des groupes et structures »,
-- which replaces the team link's 7 players + 3 staff of 10/12). NOT APPLIED: Cyber review, then the user's go.
-- Needs 20261212100000_group_caps.sql. Rollback: supabase/rollback/20261212100100_rollback.sql (bodies of
-- 20261211100000 back). Tests: scripts/test-group-caps.mjs.
--
-- The team link reads the group's counts (private.group_counts: members, guests, seats still waiting) and the caps of
-- private.group_cap, the single source of 5 starters, 3 subs, 8 players, 5 staff:
--   - team_link_cap reads group_cap (and knows subs),
--   - team_link_seats returns the group's counts instead of the link's own seats per role, so a person who came by a
--     group code, a guest, or a member who left the group are seen by the link too. The owner's seat never counts as
--     staff (an owner who plays counts as a player, T4),
--   - team_link_full greys « sub » at 3 subs (or 8 players), « starter » at 5 starters (or 8 players), staff at 5,
--   - the claim also locks the group's row, as the guard of 20261212100000 does, before counting,
--   - team_link_member_roles: a coach who becomes owner through the link keeps the coach label (owner + coach), point 1
--     of § 1.5 of the spec. A label only: the sync trigger keeps an owner's staff_roles empty, no right comes from it,
--   - the seat binding (e-mail confirmed) never fails the confirmation: if the group is full by then (GROUP_FULL),
--     the account is confirmed without the group and its seat is freed,
--     That account has no group and no beta access record (Cyber GC3): it is kept in private.group_link_refused, and
--     admin_team_links counts those per team (refused). Decided 11/12 (option a): the hourly team-link purge deletes
--     such an account 24 h after its confirmation, with its guards (see the end of this file),
--   - admin_team_link_set_owner (Cyber GC1, GC4) works from the roles held now and no longer clears the request's
--     identity: see its own comment,
--   - the sync trigger of 20261202130000 accepts that hand-over through a flag local to the transaction (GC4),
--   - admin_team_links also returns subs in caps, the group's counts, the roles full and the quotas over their cap.
-- Every definer function pins search_path = ''. Re-runnable. No semicolon inside a comment.

/** Seats of a team link, read from the group's caps (20261212100000). */
create or replace function private.team_link_cap(p_kind text) returns integer language sql immutable set search_path = ''
as $$ select private.group_cap(p_kind) $$;
revoke all on function private.team_link_cap(text) from public, anon, authenticated;

/** The group's counts as the link sees them: { starters, subs, players, staff, tryouts } (private.group_counts). */
create or replace function private.team_link_seats(p_group uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$ select private.group_counts(p_group) $$;
revoke all on function private.team_link_seats(uuid) from public, anon, authenticated;

/** The roles that are full, from the group's counts: starter (5 starters or 8 players), sub (3 subs or 8 players),
 *  coach, manager, analyst (5 staff). */
create or replace function private.team_link_full(p_seats jsonb)
returns jsonb language sql immutable set search_path = ''
as $$
  with c as (
    select coalesce((p_seats ->> 'players')::int, 0) as players, coalesce((p_seats ->> 'starters')::int, 0) as starters,
           coalesce((p_seats ->> 'subs')::int, 0) as subs, coalesce((p_seats ->> 'staff')::int, 0) as staff
  )
  select jsonb_build_object(
    'coach',   c.staff >= private.team_link_cap('staff'),
    'manager', c.staff >= private.team_link_cap('staff'),
    'analyst', c.staff >= private.team_link_cap('staff'),
    'starter', c.players >= private.team_link_cap('players') or c.starters >= private.team_link_cap('starters'),
    'sub',     c.players >= private.team_link_cap('players') or c.subs >= private.team_link_cap('subs'))
  from c
$$;
revoke all on function private.team_link_full(jsonb) from public, anon, authenticated;

/** The roles a seat gives in group_members: the role picked, with 'owner' first if they hold it. A coach owner keeps
 *  the coach label, a manager or analyst owner holds 'owner' alone, a player owner keeps starter or sub. */
create or replace function private.team_link_member_roles(p_role text, p_owner boolean)
returns text[] language sql immutable set search_path = ''
as $$
  select case
    when not p_owner then array[p_role]
    when p_role in ('starter', 'sub', 'coach') then array['owner', p_role]
    else array['owner']
  end
$$;
revoke all on function private.team_link_member_roles(text, boolean) from public, anon, authenticated;

-- redeem-invite-link (service role): body of 20261211100000, plus the group's row lock before counting.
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
  delete from public.group_invite_link_joins j where j.joined_at is null and j.user_id is null and not private.group_seat_live(j);
  select * into v_row from public.group_invite_links
   where token_hash = p_token_hash and revoked_at is null and expires_at > now() for update;
  if v_row.group_id is null then return null; end if;
  -- Same lock as the guard of 20261212100000: a group code or a role change cannot take the seat counted here.
  perform 1 from public.groups where id = v_row.group_id for no key update;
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

/** Cyber GC3: the accounts whose team-link seat was refused at the confirmation because the group was full by then
 *  (one row per account, the last refusal). The team may be deleted before the purge: group_id becomes null and the
 *  row stays, so the purge still finds the account (Cyber, final review). */
create table if not exists private.group_link_refused (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  group_id    uuid references public.groups (id) on delete set null,
  role        text not null,
  refused_at  timestamptz not null default now()
);
revoke all on private.group_link_refused from public, anon, authenticated;

-- GI2: body of 20261211100000. The seat's binding runs in its own block: a GROUP_FULL there (the group filled by
-- another path in between) frees the seat and lets the address be confirmed, without the group.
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
    begin
      select * into v_link from public.group_invite_links where group_id = j.group_id for update;
      select m.user_id into v_owner from public.group_members m where m.group_id = j.group_id and m.role = 'owner' limit 1;
      v_owner_role := (select k.role from public.group_invite_link_joins k
                        where k.group_id = j.group_id and k.user_id = v_owner and k.joined_at is not null
                        order by k.joined_at limit 1);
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
        update public.group_members set roles = private.team_link_member_roles(v_owner_role, true)
         where group_id = j.group_id and user_id = v_owner;
      end if;
    exception when raise_exception then
      if sqlerrm is distinct from 'GROUP_FULL' then raise; end if;
      delete from public.group_invite_link_joins where id = j.id;
      insert into private.group_link_refused (user_id, group_id, role) values (new.id, j.group_id, j.role)
      on conflict (user_id) do update set group_id = excluded.group_id, role = excluded.role, refused_at = now();
    end;
  end loop;
  return new;
end;
$$;
revoke all on function private.group_link_bind_on_confirm() from public, anon, authenticated;

-- Cyber TA1, GC1, GC4: the admin makes a member the team's owner.
--   GC1: from the roles each one holds now, never from the role picked on the link: the new owner gets 'owner' added
--   to theirs, the former owner loses 'owner' and keeps the rest (a coach label becomes their coach role). Only a
--   former owner left with no role at all takes the role they picked on the link, or sub.
--   The new owner is promoted first, so that a group at 5 staff can still change owners (the new owner leaves the
--   staff count before the former one may join it). Two owners for a moment: the one-owner check is deferred.
--   GC4: the request's identity is no longer cleared. A flag local to the transaction (app.owner_handover) lets the
--   sync trigger's Cyber B1 rule accept this hand-over from an app admin with the second factor, auth.uid() stays
--   the admin's for every other trigger (devadmin_guard included).
create or replace function public.admin_team_link_set_owner(p_group uuid, p_user uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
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
  update public.group_invite_links set auto_owner = null where group_id = p_group;
  perform set_config('app.owner_handover', 'on', true);
  update public.group_members set roles = private.roster_roles_canonical(roles || array['owner'])
   where group_id = p_group and user_id = p_user;
  if v_owner is not null then
    update public.group_members
       set roles = coalesce(nullif(array_remove(roles, 'owner'), '{}'::text[]),
                            array[coalesce(private.team_link_picked(p_group, v_owner), 'sub')])
     where group_id = p_group and user_id = v_owner;
  end if;
  perform set_config('app.owner_handover', '', true);
  update public.groups set created_by = p_user where id = p_group;
  perform private.notify(p_user, 'group_ownership_received',
    jsonb_build_object('groupId', p_group, 'groupName', (select name from public.groups where id = p_group),
                       'byName', 'Ascend', 'formerOwnerRole', coalesce(private.team_link_picked(p_group, v_owner), 'none')),
    '/coaching');
end;
$$;
revoke all on function public.admin_team_link_set_owner(uuid, uuid) from public, anon;
grant execute on function public.admin_team_link_set_owner(uuid, uuid) to authenticated;

-- Cyber GC4: body of 20261202130000, the B1 rule lets the flagged hand-over above through (and nothing else).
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
     and private.group_role(new.group_id, (select auth.uid())) is distinct from 'owner'
     -- Cyber GC4: the admin's owner hand-over on a team link (admin_team_link_set_owner), flagged for its own
     -- transaction only, and only for an app admin with the second factor.
     and not (coalesce(current_setting('app.owner_handover', true), '') = 'on' and private.team_link_admin_ok()) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.group_members_sync_roles() from public, anon, authenticated;

-- The admin's list: body of 20261211100000, plus subs in caps, the group's counts (counts), the roles full (full)
-- the quotas over their cap (overLimit) and the accounts confirmed after the team was full (refused, GC3). Never an
-- e-mail.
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
      'counts', private.group_counts(l.group_id),
      'full', private.team_link_full(private.group_counts(l.group_id)),
      'overLimit', to_jsonb(private.group_caps_over(private.group_counts(l.group_id))),
      'refused', (select count(*) from private.group_link_refused r where r.group_id = l.group_id),
      'caps', jsonb_build_object('players', private.team_link_cap('players'), 'starters', private.team_link_cap('starters'),
                                 'subs', private.team_link_cap('subs'), 'staff', private.team_link_cap('staff')))
      order by l.created_at desc)
    from public.group_invite_links l join public.groups g on g.id = l.group_id), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_team_links() from public, anon;
grant execute on function public.admin_team_links() to authenticated;

-- Cyber GC3, decided by the user on 11/12 (option a): an account confirmed through a team link whose seat was refused
-- at the confirmation (the group full by then, private.group_link_refused) is deleted by the hourly team-link purge of
-- 20261211100200, 24 h after that confirmation, with the same guards: never an account that has, at the time of the
-- purge, a beta access record (access code, single invite link, admin), is an app admin, is a member of any group, or
-- holds any other team-link seat (joined, or still waiting). The purge stays OFF until 20261211100300 turns it on.

/** The confirmed accounts the purge would delete at p_now because their team-link seat was refused (GC3). */
create or replace function private.group_link_refused_accounts(p_now timestamptz default now())
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select distinct r.user_id
    from private.group_link_refused r
    join auth.users u on u.id = r.user_id
   where r.refused_at < p_now - interval '24 hours'
     and u.email_confirmed_at is not null
     and u.email_confirmed_at < p_now - interval '24 hours'
     and not exists (select 1 from private.beta_access b where b.user_id = u.id)
     and not exists (select 1 from public.app_admins a where a.user_id = u.id)
     and not exists (select 1 from public.group_members m where m.user_id = u.id)
     and not exists (select 1 from public.group_invite_link_joins k where k.user_id = u.id)
$$;
revoke all on function private.group_link_refused_accounts(timestamptz) from public, anon, authenticated;

/** Body of 20261211100200 (unconfirmed accounts), plus the refused ones above. Returns how many accounts were
 *  actually deleted (an account kept by the last check is not counted). */
create or replace function private.purge_unconfirmed_group_link_accounts(p_now timestamptz default now())
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_refused uuid[];
  v_n integer := 0;
  v_k integer;
begin
  select coalesce(array_agg(id), '{}') into v_ids from private.group_link_unconfirmed_accounts(p_now) as id;
  select coalesce(array_agg(id), '{}') into v_refused from private.group_link_refused_accounts(p_now) as id;
  if cardinality(v_ids) > 0 then
    delete from public.group_invite_link_joins where user_id = any(v_ids) and joined_at is null;
    delete from auth.users where id = any(v_ids) and email_confirmed_at is null;
    get diagnostics v_k = row_count;
    v_n := v_n + v_k;
  end if;
  if cardinality(v_refused) > 0 then
    -- Checked again in the same statement as the deletion (a group joined since the list was read keeps the account).
    delete from auth.users u
     where u.id = any(v_refused) and u.email_confirmed_at is not null
       and not exists (select 1 from public.group_members m where m.user_id = u.id)
       and not exists (select 1 from private.beta_access b where b.user_id = u.id)
       and not exists (select 1 from public.app_admins a where a.user_id = u.id)
       and not exists (select 1 from public.group_invite_link_joins k where k.user_id = u.id);
    get diagnostics v_k = row_count;
    v_n := v_n + v_k;
  end if;
  return v_n;
end;
$$;
revoke all on function private.purge_unconfirmed_group_link_accounts(timestamptz) from public, anon, authenticated;
