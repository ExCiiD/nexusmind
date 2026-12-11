-- Champion Pool: the roles the staff add by hand to a player, shared with the group (11/12/2026, beta.2 audit, the
-- limit left by the multi-role Champion Pool: « un rôle ajouté à la main doit être vu par tout le staff du groupe »).
-- WRITTEN, NOT APPLIED: Cyber review, PGlite test (scripts/test-group-pool-roles.mjs), then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261211130000_rollback.sql. No Realtime publication.
--
-- Each staff member keeps their own copy of the team and its pools on their PC (Champion Pool, Draft Sim), so a
-- player cannot be named by a local id. A player is named by `player_key`:
--   'puuid:<riot puuid>' when the app knows it, else 'riot:<name#tag>' in lower case (src/lib/groupPoolRolesCore.ts
--   playerKeyOf). Reading matches either.
-- `lanes`: the lanes added by hand besides the player's main one (TOP, JUNGLE, MID, ADC, SUPPORT). The roles played in
-- team games are detected by each PC's auto-fill and need no row.
--
-- Read (RLS): the group's members (a player sees the lanes their staff gave them). Write: only through
-- public.set_group_pool_roles, by the group's staff (owner, coach, analyst, manager); an empty list deletes the row.
-- At most 300 rows per group. The row says who changed it last (updated_by), nothing else about anyone.

create table if not exists public.group_pool_roles (
  group_id   uuid not null references public.groups (id) on delete cascade,
  player_key text not null check (player_key ~ '^(puuid:[A-Za-z0-9_-]{20,100}|riot:[^#[:cntrl:]]{1,32}#[^#[:cntrl:]]{1,8})$'),
  lanes      text[] not null check (cardinality(lanes) between 1 and 5 and lanes <@ array['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']::text[]),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (group_id, player_key)
);

alter table public.group_pool_roles enable row level security;
revoke all on table public.group_pool_roles from public, anon, authenticated;
grant select on table public.group_pool_roles to authenticated;

drop policy if exists group_pool_roles_select on public.group_pool_roles;
create policy group_pool_roles_select on public.group_pool_roles for select to authenticated
  using (private.group_role(group_id) is not null);

-- p_lanes: the whole list for that player (replaces it); empty or null = no extra lane (the row goes).
-- Answers the lanes stored.
create or replace function public.set_group_pool_roles(p_group uuid, p_player_key text, p_lanes text[])
returns text[]
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_lanes text[];
  v_count integer;
begin
  if v_uid is null or private.group_role(p_group) is null then
    raise exception 'NOT_A_MEMBER' using errcode = '42501';
  end if;
  -- Staff by the member row itself (not private.has_group_role, which the DevAdmin read-only view can widen).
  if not exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = v_uid
                   and (m.role in ('owner', 'coach', 'analyst', 'manager') or m.staff_roles && array['owner', 'coach', 'analyst', 'manager']::text[])) then
    raise exception 'NOT_STAFF' using errcode = '42501';
  end if;
  if p_player_key is null or p_player_key !~ '^(puuid:[A-Za-z0-9_-]{20,100}|riot:[^#[:cntrl:]]{1,32}#[^#[:cntrl:]]{1,8})$' then
    raise exception 'BAD_PLAYER' using errcode = '22023';
  end if;
  if p_lanes is not null and (cardinality(p_lanes) > 5 or not (p_lanes <@ array['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']::text[])) then
    raise exception 'BAD_LANES' using errcode = '22023';
  end if;
  -- In the lanes' order, each once.
  select coalesce(array_agg(l order by array_position(array['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']::text[], l)), '{}')
  into v_lanes from (select distinct unnest(coalesce(p_lanes, '{}')) as l) x;

  if cardinality(v_lanes) = 0 then
    delete from public.group_pool_roles r where r.group_id = p_group and r.player_key = p_player_key;
    return v_lanes;
  end if;
  select count(*) into v_count from public.group_pool_roles r where r.group_id = p_group and r.player_key <> p_player_key;
  if v_count >= 300 then
    raise exception 'GROUP_FULL' using errcode = '54000';
  end if;
  insert into public.group_pool_roles as r (group_id, player_key, lanes, updated_by, updated_at)
  values (p_group, p_player_key, v_lanes, v_uid, now())
  on conflict (group_id, player_key) do update set lanes = excluded.lanes, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  return v_lanes;
end;
$$;
revoke all on function public.set_group_pool_roles(uuid, text, text[]) from public, anon;
grant execute on function public.set_group_pool_roles(uuid, text, text[]) to authenticated;
