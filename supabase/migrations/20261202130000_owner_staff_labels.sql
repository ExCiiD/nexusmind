-- 02/12 (user decision, DECISIONS 02/12): the owner may tick coach, manager or analyst on THEIR OWN line of the Roles
-- popup, as a display label only (« Propriétaire · Coach »). The owner keeps exactly the rights they have today.
--
-- How rights stay untouched: the labels live in group_members.roles ONLY. The owner's older columns are unchanged
-- (role 'owner', staff_roles '{}' as forced since 20261130120000), and every right check reads those columns, never
-- `roles` (has_group_role, can_read_wellbeing, can_read_player_table, can_read_synced_row, the notification fan-outs,
-- hand_over_groups_of…: checked against production on 02/12, none reads `roles`). So no right is derived from a label.
--
-- What changes:
--   - set_roster_roles accepts owner + coach / manager / analyst when the CALLER is the owner editing their OWN row
--     (anyone else, or the owner on another row, keeps INVALID). No notification for a label (no right changed);
--   - the sync trigger keeps the owner's labels when an older RPC writes the owner's row (set_my_also_plays…). A
--     member promoted to owner by the hand-over still starts with the owner role only, as today;
--   - nobody gives or takes owner here (OWNER_FIXED), unchanged.
--   - group_members_roles_check no longer forbids owner + coach / manager / analyst in `roles`. The constraint on
--     the older column stays as it is: group_members_staff_roles_check still requires an owner's staff_roles to be
--     empty, so a label can never reach a right even by a direct write.
-- Re-runnable (create or replace, drop ... if exists). Rollback: supabase/rollback/20261202130000_rollback.sql.

alter table public.group_members drop constraint if exists group_members_roles_check;
alter table public.group_members add constraint group_members_roles_check check (
  cardinality(roles) between 1 and 7
  and roles <@ array['owner', 'coach', 'manager', 'analyst', 'starter', 'sub', 'tryout']::text[]
  and private.text_array_is_distinct(roles)
  and not (roles @> array['starter', 'sub']::text[])
);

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

-- Sets a person's whole role list (members: p_user, guests: p_guest, exactly one). Returns the list stored.
--   - owner, coach, manager: starter, sub, tryout of anyone in the group;
--   - the owner only: coach, manager, analyst (#39);
--   - 02/12: the owner may hold coach, manager, analyst as display labels on their OWN row only (no right: staff_roles
--     stays empty for the owner, see the sync trigger);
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
  if cardinality(v_roles) = 0 then
    raise exception 'NO_ROLE' using errcode = '23514';
  end if;

  select coalesce(array_agg(r order by r), '{}') into v_staff_old from unnest(v_member.roles) r where r in ('coach', 'manager', 'analyst');
  select coalesce(array_agg(r order by r), '{}') into v_staff_new from unnest(v_roles) r where r in ('coach', 'manager', 'analyst');
  -- 02/12: the owner's labels change only by the owner on their own row (the owner row is the caller's: one owner).
  -- Labels sent back unchanged (a coach moving the owner from sub to starter) are fine.
  if 'owner' = any(v_roles) and v_staff_old is distinct from v_staff_new and p_user is distinct from v_uid then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  if v_staff_old is distinct from v_staff_new and private.group_role(p_group, v_uid) is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_roles is distinct from v_member.roles then
    update public.group_members set roles = v_roles where group_id = p_group and user_id = p_user;
  end if;

  -- Staff changes are told like set_member_staff_roles does (#39). Not the owner's labels: no right changed.
  if 'owner' = any(v_roles) then
    return v_roles;
  end if;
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
