-- 12/12/2026, lot 1 of docs/notes/SPEC_STRUCTURES_11-12.md (DECISIONS 11/12 « Taille des groupes et structures »,
-- « réponses aux 12 questions » points 1 to 3, « trous T1-T4 »). NOT APPLIED: Cyber review, then the user's go.
-- Rollback: supabase/rollback/20261212100000_rollback.sql (run the rollback of 20261212100100 first).
-- Tests: scripts/test-group-caps.mjs.
--
-- The size of a team group, checked by the database on every path that adds a person or changes roles:
--   - players (starter or sub) 8 at most, of whom 5 starters and 3 subs. An owner who plays counts as a player (T4),
--   - staff (coach, manager, analyst) 5 at most, any mix. A member who also plays counts as a player only, the owner
--     never counts as staff (their coach, manager or analyst ticks are display labels, 02/12),
--   - the owner role alone counts in no quota,
--   - tryouts (a member or guest whose only player role is tryout) are outside the 8 players, but 5 at most at once
--     per group (T1). The 30 guests per group of add_group_guest stay,
--   - coaching groups have none of these limits.
-- Counted: members, guests without an account not merged yet (a guest tied to a member of the group, by its merge
-- proposal or by the same puuid verified on both sides, is that member: one person, with the roles of both together,
-- Cyber GC2), and the team-link seats still waiting for their account or its
-- confirmation (GI3: 10 minutes or 24 h), so that no other path takes a seat promised to a sign-up.
--
-- One trigger, before every insert or roles change on group_members and group_guest_players (and a merge or unmerge
-- of a guest). It locks the group's row (two additions at once cannot both take the last seat), counts before and
-- after the change, and refuses with GROUP_FULL (errcode P0001, the quota in DETAIL: players, starters, subs, staff
-- or tryouts) only when a quota is over its cap after the change AND that count grows. So a group already over a cap
-- (none in production on 11/12) is frozen, never broken: removing someone, moving a starter to the bench when the
-- bench has room, dropping a role always pass. Nobody is ever removed or moved by Ascend.
-- Being on the tables, the rule covers join_group (group code), set_roster_roles, the older role RPCs, add_group_guest,
-- update_group_guest, confirm_guest_merge and undo_guest_merge, the tryout given by a trial, transfer_group_ownership
-- and the team link (20261212100100 makes the link read the same counts).
-- group_caps_status tells a member of the group (or the DevAdmin view) the counts, caps and quotas full or over, for
-- the screens. Every definer function pins search_path = ''. Re-runnable. No semicolon inside a comment.

-- 1. The caps, single source of the numbers -----------------------------------------------------------------------------

create or replace function private.group_cap(p_kind text) returns integer language sql immutable set search_path = ''
as $$ select case p_kind when 'starters' then 5 when 'subs' then 3 when 'players' then 8 when 'staff' then 5 when 'tryouts' then 5 end $$;
revoke all on function private.group_cap(text) from public, anon, authenticated;

-- 2. The counts ---------------------------------------------------------------------------------------------------------

/** The counts of a team group ({ starters, subs, players, staff, tryouts }), with one row put in place of the stored
 *  one with the same key (p_member: the member's row as it will be, p_guest: the guest's). A null row: the stored
 *  state. A guest is the same person as a member of the group when that member is its merge candidate, or when both
 *  hold the same puuid, verified on both sides (Cyber GC2). That person counts once, with the roles of both together
 *  (a tryout member whose guest is a starter counts as a starter), so tying a guest to a member never frees a seat.
 *  At most one guest per puuid in a group (unique index), so at most one guest is tied to a member by puuid. */
create or replace function private.group_counts_with(
  p_group uuid, p_member public.group_members, p_guest public.group_guest_players)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with m as (
    select gm.user_id, gm.roles, gm.puuid, gm.puuid_status from public.group_members gm
     where gm.group_id = p_group and gm.user_id is distinct from (p_member).user_id
    union all
    select (p_member).user_id, (p_member).roles, (p_member).puuid, (p_member).puuid_status
     where (p_member).user_id is not null
  ),
  gu as (
    select gp.roles, gp.merge_candidate_user_id as cand, gp.puuid, gp.puuid_status from public.group_guest_players gp
     where gp.group_id = p_group and gp.merged_user_id is null and gp.id is distinct from (p_guest).id
    union all
    select (p_guest).roles, (p_guest).merge_candidate_user_id, (p_guest).puuid, (p_guest).puuid_status
     where (p_guest).id is not null and (p_guest).merged_user_id is null
  ),
  -- Each live guest, with the member it is (null: a person of their own).
  g as (
    select gu.roles,
           (select m.user_id from m
             where m.user_id = gu.cand
                or (gu.puuid is not null and gu.puuid_status = 'verified' and m.puuid = gu.puuid and m.puuid_status = 'verified')
             order by (m.user_id = gu.cand) desc nulls last limit 1) as same
      from gu
  ),
  people as (
    select m.roles || coalesce((select array_agg(r) from g, unnest(g.roles) as r where g.same = m.user_id), '{}') as roles,
           m.roles as own, false as guest
      from m
    union all
    select g.roles, g.roles, true from g where g.same is null
  ),
  seats as (
    select j.role from public.group_invite_link_joins j
     where j.group_id = p_group and j.joined_at is null and private.group_seat_live(j)
  ),
  c as (
    select
      (select count(*) from people where 'starter' = any(roles))::int + (select count(*) from seats where role = 'starter')::int as starters,
      (select count(*) from people where 'sub' = any(roles) and not 'starter' = any(roles))::int
        + (select count(*) from seats where role = 'sub')::int as subs,
      ((select count(*) from people where not guest and own && array['coach', 'manager', 'analyst'] and not 'owner' = any(own)
                                     and not roles && array['starter', 'sub', 'tryout']))::int
        + (select count(*) from seats where role in ('coach', 'manager', 'analyst'))::int as staff,
      (select count(*) from people where 'tryout' = any(roles) and not roles && array['starter', 'sub'])::int as tryouts
  )
  select jsonb_build_object('starters', c.starters, 'subs', c.subs, 'players', c.starters + c.subs,
                            'staff', c.staff, 'tryouts', c.tryouts)
    from c
$$;
revoke all on function private.group_counts_with(uuid, public.group_members, public.group_guest_players) from public, anon, authenticated;

/** The counts of a group as stored. */
create or replace function private.group_counts(p_group uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$ select private.group_counts_with(p_group, null::public.group_members, null::public.group_guest_players) $$;
revoke all on function private.group_counts(uuid) from public, anon, authenticated;

/** The quotas of a count over their cap, in a fixed order. */
create or replace function private.group_caps_over(p_counts jsonb)
returns text[] language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(k order by o), '{}')
    from unnest(array['players', 'starters', 'subs', 'staff', 'tryouts']) with ordinality as q(k, o)
   where coalesce((p_counts ->> k)::int, 0) > private.group_cap(k)
$$;
revoke all on function private.group_caps_over(jsonb) from public, anon, authenticated;

-- 3. The guard --------------------------------------------------------------------------------------------------------

create or replace function private.group_caps_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_before jsonb;
  v_after jsonb;
  k text;
begin
  -- Checked: a member's roles (or a move), a guest's roles, merge, puuid, puuid_status or merge proposal (Cyber GC2:
  -- what ties a guest to a member). Not checked: a member's Riot ID or puuid, and a guest's merge proposal withdrawn by
  -- the trigger on group_members (pg_trigger_depth above 1) when that member's puuid changes, so a member can always
  -- change their Riot ID. Such a change may push a group over a cap, which then freezes it (no addition). It needs a
  -- guest tied to that member, one at most per puuid.
  -- (Nested: an AND does not keep PL/pgSQL from reading a column the other table does not have.)
  if tg_op = 'UPDATE' then
    if tg_table_name = 'group_members' then
      if new.roles is not distinct from old.roles and new.group_id = old.group_id and new.user_id = old.user_id then
        return new;
      end if;
    elsif (new.roles, new.merged_user_id, new.group_id, new.puuid, new.puuid_status, new.merge_candidate_user_id)
          is not distinct from (old.roles, old.merged_user_id, old.group_id, old.puuid, old.puuid_status, old.merge_candidate_user_id) then
      return new;
    elsif pg_trigger_depth() > 1
          and (new.roles, new.merged_user_id, new.group_id, new.puuid, new.puuid_status)
              is not distinct from (old.roles, old.merged_user_id, old.group_id, old.puuid, old.puuid_status) then
      return new;
    end if;
  end if;
  -- One change at a time per group: the second waits here, then counts with the first one committed.
  select g.kind into v_kind from public.groups g where g.id = new.group_id for no key update;
  if v_kind is null or v_kind = 'coaching' then return new; end if;

  v_before := private.group_counts(new.group_id);
  if tg_table_name = 'group_members' then
    v_after := private.group_counts_with(new.group_id, new, null::public.group_guest_players);
  else
    v_after := private.group_counts_with(new.group_id, null::public.group_members, new);
  end if;
  foreach k in array array['players', 'starters', 'subs', 'staff', 'tryouts'] loop
    if (v_after ->> k)::int > private.group_cap(k) and (v_after ->> k)::int > (v_before ->> k)::int then
      raise exception 'GROUP_FULL' using errcode = 'P0001', detail = k,
        hint = format('%s: %s of %s', k, v_after ->> k, private.group_cap(k));
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.group_caps_guard() from public, anon, authenticated;

-- Named to fire after group_members_sync_roles and group_members_sync_roles_coach_level (before triggers of the same
-- timing fire by name), so it reads the roles an older RPC's write turns into. Any update, not « update of roles »:
-- the roles may be set by the sync trigger from the older columns.
drop trigger if exists group_members_zz_caps_guard on public.group_members;
create trigger group_members_zz_caps_guard
  before insert or update on public.group_members
  for each row execute function private.group_caps_guard();

drop trigger if exists group_guest_players_zz_caps_guard on public.group_guest_players;
create trigger group_guest_players_zz_caps_guard
  before insert or update on public.group_guest_players
  for each row execute function private.group_caps_guard();

-- 4. What the screens read ----------------------------------------------------------------------------------------------

-- For a member of the group (or an admin with the DevAdmin view of it): { limited, counts, caps, full, over }.
-- limited is false for a coaching group (no counts then). full: the quotas at or over their cap (the role to grey
-- out), over: those over it (the banner of a frozen group). Counts only, never a name.
create or replace function public.group_caps_status(p_group uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_counts jsonb;
  v_caps jsonb := jsonb_build_object('players', private.group_cap('players'), 'starters', private.group_cap('starters'),
                    'subs', private.group_cap('subs'), 'staff', private.group_cap('staff'), 'tryouts', private.group_cap('tryouts'));
begin
  if (select auth.uid()) is null or private.group_role(p_group, (select auth.uid())) is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select kind into v_kind from public.groups where id = p_group;
  if v_kind is distinct from 'team' then
    return jsonb_build_object('limited', false, 'caps', v_caps);
  end if;
  v_counts := private.group_counts(p_group);
  return jsonb_build_object(
    'limited', true,
    'counts', v_counts,
    'caps', v_caps,
    'full', to_jsonb(array(select k from unnest(array['players', 'starters', 'subs', 'staff', 'tryouts']) as k
                            where (v_counts ->> k)::int >= private.group_cap(k))),
    'over', to_jsonb(private.group_caps_over(v_counts)));
end;
$$;
revoke all on function public.group_caps_status(uuid) from public, anon;
grant execute on function public.group_caps_status(uuid) to authenticated;
