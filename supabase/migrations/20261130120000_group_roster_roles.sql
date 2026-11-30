-- Group roster roles (30/11/2026, docs/DECISIONS.md « Composition du groupe et du Lobby », contract
-- docs/contracts/roster.md).
--
-- Everyone shown in the team Lobby is officially in the group with at least one role, and roles add up:
--   starter, sub, tryout (the roster) and owner, coach, manager, analyst (the staff). Example: sub + analyst.
--
-- Model: one cumulative list per person, `roles text[]`, on public.group_members (members) and on
-- public.group_guest_players (guests without an Ascend account, roster roles only). It is the single source of truth.
-- The older columns stay, derived from it by trigger, so every rights check and older app version keeps working
-- unchanged (private.has_group_role, can_manage_roster, can_read_trials, is_group_staff, the wellbeing rule):
--   - role (the seat): owner if owner, else player when the person plays (starter, sub or tryout), else coach,
--     then manager, then analyst;
--   - staff_roles: coach, manager, analyst held besides the seat (empty for the owner, who holds every right);
--   - lineup: starter or sub;
--   - also_plays: the owner plays.
-- Writes through the older RPCs (set_member_role, set_member_staff_roles, set_member_lineup, set_my_also_plays, the
-- owner hand-over, join_group, update_group_guest, the merge) are turned back into `roles` by the same trigger, with
-- their meaning kept: a member who stops being a player (set_member_role to coach, set_my_also_plays false) leaves
-- starter, sub and tryout. A member can never end up with no role (NO_ROLE).
--
-- Rights to write: set_roster_roles (below): owner, coach, manager for starter, sub and tryout. The staff roles stay
-- the owner's (#39). Nobody gives or takes `owner` here: one owner per group (deferred check), handed over as before.
-- Cyber B1 (30/11): the seat and also_plays decide who reads the shared wellbeing (#39: a staff member who plays never
-- does). So for a member who holds a staff role or owner, a change of seat or also_plays is the owner's alone, by any
-- path (set_roster_roles, set_member_lineup, the merge, a trial): the sync trigger refuses it with FORBIDDEN when a
-- signed-in caller who is not the group's owner makes it. Paths without a signed-in user (hand-over, jobs) stay free.
--
-- Data migration, nothing lost: lineup becomes starter or sub, an open trial (invited, trialing) becomes tryout, the
-- seat and staff_roles become the staff roles. A member who plays with none of those becomes sub, so they stay
-- in the roster. Guests: lineup and open trial, the same way. A guest with no roster role is kept but not shown.
--
-- Re-runnable. No semicolon inside a comment.

-- 1. Columns ------------------------------------------------------------------------------------------------------

alter table public.group_members add column if not exists roles text[] not null default '{}';
alter table public.group_guest_players add column if not exists roles text[] not null default '{}';
revoke update (roles) on public.group_members from anon, authenticated;
revoke insert, update, delete on public.group_guest_players from anon, authenticated;

-- 2. Pure helpers -------------------------------------------------------------------------------------------------

-- The roles in their fixed order, without duplicates or unknown values.
create or replace function private.roster_roles_canonical(p text[])
returns text[] language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(r order by array_position(array['owner', 'coach', 'manager', 'analyst', 'starter', 'sub', 'tryout'], r)), '{}')
  from (select distinct r from unnest(coalesce(p, '{}')) as r
        where r = any(array['owner', 'coach', 'manager', 'analyst', 'starter', 'sub', 'tryout'])) d
$$;

create or replace function private.roster_roles_plays(p text[])
returns boolean language sql immutable set search_path = ''
as $$ select coalesce(p, '{}') && array['starter', 'sub', 'tryout'] $$;

-- The seat (group_members.role) a role list gives. Null for an empty list.
create or replace function private.roster_seat(p text[])
returns text language sql immutable set search_path = ''
as $$
  select case
    when 'owner' = any(p) then 'owner'
    when private.roster_roles_plays(p) then 'player'
    when 'coach' = any(p) then 'coach'
    when 'manager' = any(p) then 'manager'
    when 'analyst' = any(p) then 'analyst'
  end
$$;

revoke all on function private.roster_roles_canonical(text[]) from public, anon;
revoke all on function private.roster_roles_plays(text[]) from public, anon;
revoke all on function private.roster_seat(text[]) from public, anon;

-- 3. Sync triggers ----------------------------------------------------------------------------------------------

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
           || case when new.role = 'owner' then '{}'::text[] else coalesce(new.staff_roles, '{}') end;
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
  -- The older columns, always from the roles.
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

drop trigger if exists group_members_sync_roles on public.group_members;
create trigger group_members_sync_roles
  before insert or update on public.group_members
  for each row execute function private.group_members_sync_roles();

create or replace function private.group_guest_players_sync_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and cardinality(new.roles) = 0
     or tg_op = 'UPDATE' and new.roles is not distinct from old.roles and new.lineup is distinct from old.lineup then
    new.roles := private.roster_roles_canonical(
      case when new.lineup is null then '{}'::text[] else array[new.lineup] end
      || case when tg_op = 'UPDATE' and 'tryout' = any(old.roles) then array['tryout'] else '{}'::text[] end);
  else
    new.roles := private.roster_roles_canonical(new.roles);
  end if;
  new.lineup := case when 'starter' = any(new.roles) then 'starter' when 'sub' = any(new.roles) then 'sub' end;
  return new;
end;
$$;
revoke all on function private.group_guest_players_sync_roles() from public, anon, authenticated;

drop trigger if exists group_guest_players_sync_roles on public.group_guest_players;
create trigger group_guest_players_sync_roles
  before insert or update on public.group_guest_players
  for each row execute function private.group_guest_players_sync_roles();

-- An open trial (invited, trialing) gives the tryout role to its guest or member. Never taken away here: after a
-- decision, the staff sets the roles (keeps them as starter or sub, or removes tryout).
create or replace function private.trial_candidates_give_tryout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status not in ('invited', 'trialing') then
    return null;
  end if;
  if new.guest_id is not null then
    update public.group_guest_players set roles = private.roster_roles_canonical(roles || array['tryout'])
    where id = new.guest_id and group_id = new.group_id and merged_user_id is null and not ('tryout' = any(roles));
  end if;
  if new.user_id is not null then
    -- A pure player only: for a staff member, tryout would change their seat (Cyber B1), the owner sets it by hand.
    update public.group_members set roles = private.roster_roles_canonical(roles || array['tryout'])
    where group_id = new.group_id and user_id = new.user_id and not ('tryout' = any(roles))
      and not (roles && array['owner', 'coach', 'manager', 'analyst']);
  end if;
  return null;
end;
$$;
revoke all on function private.trial_candidates_give_tryout() from public, anon, authenticated;

drop trigger if exists trial_candidates_give_tryout on public.trial_candidates;
create trigger trial_candidates_give_tryout
  after insert or update of status, user_id, guest_id on public.trial_candidates
  for each row execute function private.trial_candidates_give_tryout();

-- 4. Existing data ------------------------------------------------------------------------------------------------

-- Members: seat and staff_roles, lineup, open trial. A member who plays with none of them goes on the bench.
update public.group_members m set roles = private.roster_roles_canonical(
    (case when m.role = 'player' then '{}'::text[] else array[m.role] end)
    || (case when m.role = 'owner' then '{}'::text[] else coalesce(m.staff_roles, '{}') end)
    || (case when m.lineup is null then '{}'::text[] else array[m.lineup] end)
    || (case when m.role <> 'owner' and exists (
          select 1 from public.trial_candidates t
          where t.group_id = m.group_id and t.user_id = m.user_id and t.status in ('invited', 'trialing'))
        then array['tryout'] else '{}'::text[] end)
    || (case when (m.role = 'player' or (m.role = 'owner' and m.also_plays)) and m.lineup is null
             and not exists (
               select 1 from public.trial_candidates t
               where t.group_id = m.group_id and t.user_id = m.user_id and t.status in ('invited', 'trialing'))
        then array['sub'] else '{}'::text[] end))
where cardinality(m.roles) = 0;

-- Guests: lineup and open trial.
update public.group_guest_players g set roles = private.roster_roles_canonical(
    (case when g.lineup is null then '{}'::text[] else array[g.lineup] end)
    || (case when exists (
          select 1 from public.trial_candidates t
          where t.guest_id = g.id and t.group_id = g.group_id and t.status in ('invited', 'trialing'))
        then array['tryout'] else '{}'::text[] end))
where cardinality(g.roles) = 0 and g.merged_user_id is null;

-- 5. Constraints --------------------------------------------------------------------------------------------------

alter table public.group_members drop constraint if exists group_members_roles_check;
alter table public.group_members add constraint group_members_roles_check check (
  cardinality(roles) between 1 and 7
  and roles <@ array['owner', 'coach', 'manager', 'analyst', 'starter', 'sub', 'tryout']::text[]
  and private.text_array_is_distinct(roles)
  and not (roles @> array['starter', 'sub']::text[])
  and not ('owner' = any(roles) and roles && array['coach', 'manager', 'analyst']::text[])
);

alter table public.group_guest_players drop constraint if exists group_guest_players_roles_check;
alter table public.group_guest_players add constraint group_guest_players_roles_check check (
  roles <@ array['starter', 'sub', 'tryout']::text[]
  and private.text_array_is_distinct(roles)
  and not (roles @> array['starter', 'sub']::text[])
);

-- One owner per group, checked at the end of the transaction (a deferred constraint trigger, not a unique index):
-- the owner hand-over of an account deletion (private.hand_over_groups_of, before delete on auth.users) promotes the
-- successor while the leaving owner's row still exists, and that row goes by cascade in the same transaction.
-- Stops here, with the groups named, if one already has two owners: nobody is demoted silently.
do $$
declare
  v_dupes text;
begin
  select string_agg(group_id::text, ', ') into v_dupes
  from (select group_id from public.group_members where role = 'owner' group by group_id having count(*) > 1) d;
  if v_dupes is not null then
    raise exception 'MULTIPLE_OWNERS: %', v_dupes;
  end if;
end
$$;
create or replace function private.group_members_one_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Cyber L1: two transactions promoting an owner at once would each see one owner. One at a time per group.
  perform pg_advisory_xact_lock(hashtext(new.group_id::text));
  if (select count(*) from public.group_members where group_id = new.group_id and role = 'owner') > 1 then
    raise exception 'ONE_OWNER' using errcode = '23505';
  end if;
  return null;
end;
$$;
revoke all on function private.group_members_one_owner() from public, anon, authenticated;

drop trigger if exists group_members_one_owner on public.group_members;
create constraint trigger group_members_one_owner
  -- Any update, not "update of role": the role is set by the before trigger from `roles`, and a column-list
  -- trigger only sees the columns named in the statement.
  after insert or update on public.group_members
  deferrable initially deferred
  for each row when (new.role = 'owner')
  execute function private.group_members_one_owner();

-- 6. Writing roles ------------------------------------------------------------------------------------------------

-- Sets a person's whole role list (members: p_user, guests: p_guest, exactly one). Returns the list stored.
--   - owner, coach, manager: starter, sub, tryout of anyone in the group;
--   - the owner only: coach, manager, analyst (#39). The owner holds every right and takes no staff role;
--   - nobody gives or takes owner here (one owner, handed over as before);
--   - starter and sub do not go together, a member keeps one role at least (a guest may have none: hidden).
-- Errors: FORBIDDEN, INVALID, NOT_FOUND, OWNER_FIXED, NO_ROLE.
create or replace function public.set_roster_roles(p_group uuid, p_user uuid, p_guest uuid, p_roles text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_roles text[];
  v_member public.group_members;
  v_guest public.group_guest_players;
  v_staff_old text[];
  v_staff_new text[];
  v_added text[];
  v_removed text[];
  other record;
begin
  if v_uid is null or not private.can_manage_roster(p_group, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if (p_user is null) = (p_guest is null) or p_roles is null or cardinality(p_roles) > 7
     or exists (select 1 from unnest(p_roles) as r
                where r is null or r not in ('owner', 'coach', 'manager', 'analyst', 'starter', 'sub', 'tryout')) then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  v_roles := private.roster_roles_canonical(p_roles);
  if v_roles @> array['starter', 'sub'] then
    raise exception 'INVALID' using errcode = '22023';
  end if;

  if p_guest is not null then
    select * into v_guest from public.group_guest_players
    where id = p_guest and group_id = p_group and merged_user_id is null for update;
    if v_guest.id is null then
      raise exception 'NOT_FOUND' using errcode = 'P0002';
    end if;
    if not (v_roles <@ array['starter', 'sub', 'tryout']) then
      raise exception 'INVALID' using errcode = '22023';
    end if;
    update public.group_guest_players set roles = v_roles, updated_at = now() where id = p_guest;
    return v_roles;
  end if;

  select * into v_member from public.group_members where group_id = p_group and user_id = p_user for update;
  if v_member.user_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if ('owner' = any(v_roles)) <> ('owner' = any(v_member.roles)) then
    raise exception 'OWNER_FIXED' using errcode = '42501';
  end if;
  if 'owner' = any(v_roles) and v_roles && array['coach', 'manager', 'analyst'] then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  if cardinality(v_roles) = 0 then
    raise exception 'NO_ROLE' using errcode = '23514';
  end if;

  select coalesce(array_agg(r order by r), '{}') into v_staff_old from unnest(v_member.roles) r where r in ('coach', 'manager', 'analyst');
  select coalesce(array_agg(r order by r), '{}') into v_staff_new from unnest(v_roles) r where r in ('coach', 'manager', 'analyst');
  if v_staff_old is distinct from v_staff_new and private.group_role(p_group, v_uid) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_roles is distinct from v_member.roles then
    update public.group_members set roles = v_roles where group_id = p_group and user_id = p_user;
  end if;

  -- Staff changes are told like set_member_staff_roles does (#39).
  select coalesce(array_agg(r order by r), '{}') into v_added from unnest(v_staff_new) r where not (r = any(v_staff_old));
  select coalesce(array_agg(r order by r), '{}') into v_removed from unnest(v_staff_old) r where not (r = any(v_staff_new));
  if cardinality(v_added) > 0 or cardinality(v_removed) > 0 then
    perform private.notify(p_user, 'staff_roles_changed',
      jsonb_build_object('groupId', p_group, 'roles', to_jsonb(v_staff_new), 'added', to_jsonb(v_added), 'removed', to_jsonb(v_removed)),
      '/coaching');
    if cardinality(v_added) > 0 then
      for other in
        select user_id from public.group_members where group_id = p_group and user_id <> p_user and user_id <> v_uid
      loop
        perform private.notify(other.user_id, 'member_staff_roles_changed',
          jsonb_build_object('groupId', p_group, 'memberId', p_user, 'memberName', coalesce(v_member.display_name, '?'),
                             'roles', to_jsonb(v_staff_new), 'added', to_jsonb(v_added)),
          '/coaching');
      end loop;
    end if;
  end if;
  return v_roles;
end;
$$;
revoke all on function public.set_roster_roles(uuid, uuid, uuid, text[]) from public, anon;
grant execute on function public.set_roster_roles(uuid, uuid, uuid, text[]) to authenticated;

-- 7. The group roster: the one list the Lobby and Management read --------------------------------------------------

-- Every member (each has a role), and the unmerged guests that hold starter, sub or tryout. Any member of the group
-- reads it, a non-member gets nothing. The trial file id is given to those who read the trials only. A guest
-- carries its merge proposal (Cyber B1: shown to the staff, confirmed by them).
create or replace function public.list_group_roster(p_group uuid)
returns table (
  kind text, user_id uuid, guest_id uuid, display_name text, riot_id text, puuid text, puuid_status text,
  roles text[], is_captain boolean, lane text, platform text, merge_candidate_user_id uuid, trial_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select private.group_role(p_group) is not null as member, private.can_read_trials(p_group) as trials
  )
  select 'member', m.user_id, null::uuid, m.display_name, m.riot_id, m.puuid, m.puuid_status, m.roles, m.is_captain,
         null::text, null::text, null::uuid,
         case when (select trials from me) then (
           select t.id from public.trial_candidates t
           where t.group_id = m.group_id and t.user_id = m.user_id order by t.created_at desc limit 1) end
  from public.group_members m
  where m.group_id = p_group and (select member from me)
  union all
  select 'guest', null::uuid, g.id, g.display_name, g.game_name || '#' || g.tag_line, g.puuid, g.puuid_status, g.roles, false,
         g.lane, g.platform, g.merge_candidate_user_id,
         case when (select trials from me) then (
           select t.id from public.trial_candidates t where t.guest_id = g.id order by t.created_at desc limit 1) end
  from public.group_guest_players g
  where g.group_id = p_group and g.merged_user_id is null and g.roles && array['starter', 'sub', 'tryout']
    and (select member from me)
$$;
revoke all on function public.list_group_roster(uuid) from public, anon;
grant execute on function public.list_group_roster(uuid) to authenticated;
