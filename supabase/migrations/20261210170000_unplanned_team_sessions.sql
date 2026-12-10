-- 10/12/2026 · Sessions d'équipe non planifiées (docs/DECISIONS.md, 10/12). Teammates who play together without a
-- Planning slot (4 players in a custom, a flex) can turn the solo / automatic session Ascend opened into a team
-- session: from the Historique afterwards, or on the question asked during an automatic session when at least 2
-- teammates of the group are on the player's side. The team session then lists, fetches and syncs like any other.
--
--   1. team_sessions.unplanned (the flag the stats filter « compter les sessions d'équipe non planifiées » reads) and
--      team_sessions.created_by (who turned it into a team session). An unplanned session has no slot
--      (calendar_event_id null) and fills the slot's copy itself (event_kind flex | scrim, event times).
--      run_team_session_lifecycle joins on calendar_event_id, so it never opens or ends one: the app ends it.
--   2. public.create_unplanned_team_session: any member of the group. When an unplanned session of the group already
--      holds one of these matches (two teammates answered yes, or switched the same session), the caller joins it:
--      the missing games are added, the times widened, the caller becomes one of its responsibles.
--      Cyber US2 (docs/AUDIT_SECURITE.md, « Revue avant v2.0 »): only when the caller is already one of its responsibles
--      or is proved to have played one of the shared games (one of his verified puuids, linked accounts included, in
--      its match data). Citing a match id alone changes nothing: the session's id comes back, untouched. At most 20
--      new unplanned sessions per user per 24 h, and none starting more than 14 days back.
--   3. public.end_unplanned_team_session: its creator, one of its responsibles or the group's staff.
--   4. public.revert_unplanned_team_session (back to a solo session): its creator or the group's staff. The team
--      session is deleted with its games, reviews and feedback (cascade). The players' own games stay on their PCs.
--      Cyber US1: as soon as another responsible joined it, or someone else recorded a review or wrote feedback on
--      it, only the staff may (STAFF_ONLY), so a player never cascade-deletes his teammates' work.
-- Re-runnable: if not exists, create or replace. No semicolon inside a comment.

-- 1. The flag ----------------------------------------------------------------------------------------------------

alter table public.team_sessions add column if not exists unplanned boolean not null default false;
alter table public.team_sessions add column if not exists created_by uuid;
alter table public.team_sessions drop constraint if exists team_sessions_created_by_fkey;
alter table public.team_sessions add constraint team_sessions_created_by_fkey
  foreign key (created_by) references auth.users (id) on delete set null;
create index if not exists team_sessions_unplanned_idx on public.team_sessions (group_id) where unplanned;
create index if not exists team_sessions_unplanned_creator_idx on public.team_sessions (created_by, created_at) where unplanned;

-- Cyber US2: the member played one of these games of the session (one of his verified puuids, linked accounts
-- included, in the game's match data). False while the match data is not uploaded yet.
create or replace function private.played_unplanned_game(p_session uuid, p_match_ids text[], p_user uuid, p_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.team_session_games g
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(g.match_json -> 'info' -> 'participants') = 'array'
           then g.match_json -> 'info' -> 'participants' else '[]'::jsonb end
    ) as p(v)
    where g.session_id = p_session and g.match_id = any (p_match_ids)
      and (p.v ->> 'puuid') in (
        select m.puuid from public.group_members m
        where m.group_id = p_group and m.user_id = p_user and m.puuid is not null and m.puuid_status = 'verified'
        union
        select a.puuid from public.member_riot_accounts a
        where a.user_id = p_user and a.puuid is not null and a.puuid_status = 'verified'
      )
  )
$$;
revoke all on function private.played_unplanned_game(uuid, text[], uuid, uuid) from public, anon, authenticated;

-- Group staff for these sessions: the session managers (owner, manager, head coach, captain) and the coaches.
create or replace function private.can_manage_unplanned(p_group uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.can_manage_session(p_group, p_user)
      or private.has_group_role(p_group, array['owner', 'coach', 'manager'], p_user)
$$;
revoke all on function private.can_manage_unplanned(uuid, uuid) from public, anon, authenticated;

-- 2. Creating (or joining) ------------------------------------------------------------------------------------------

create or replace function public.create_unplanned_team_session(
  p_group_id uuid, p_kind text, p_match_ids text[], p_started_at timestamptz, p_ended_at timestamptz, p_live boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ids text[];
  v_id uuid;
  v_live boolean := coalesce(p_live, false);
  v_end timestamptz;
  v_resp uuid[];
  v_creator uuid;
begin
  if v_uid is null or p_group_id is null or private.group_role(p_group_id, v_uid) is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('flex', 'scrim') then
    raise exception 'BAD_KIND' using errcode = '22023';
  end if;
  if p_started_at is null or p_started_at > now() + interval '5 minutes' or p_started_at < now() - interval '14 days' then
    raise exception 'BAD_TIME' using errcode = '22023';
  end if;
  v_ids := array(
    select distinct m from unnest(coalesce(p_match_ids, '{}'::text[])) as u(m)
    where m ~ '^[A-Za-z0-9_]{1,64}$' and m not like 'live\_%'
  );
  if cardinality(v_ids) > 50 then
    raise exception 'TOO_MANY' using errcode = '22023';
  end if;
  if cardinality(v_ids) = 0 then
    raise exception 'NO_GAMES' using errcode = '22023';
  end if;
  v_end := case when v_live then null else greatest(coalesce(p_ended_at, now()), p_started_at) end;

  -- A teammate already made a team session of one of these games: join it.
  select s.id, s.responsible_user_ids, s.created_by into v_id, v_resp, v_creator
  from public.team_sessions s
  where s.group_id = p_group_id and s.unplanned
    and exists (select 1 from public.team_session_games g where g.session_id = s.id and g.match_id = any (v_ids))
  order by s.created_at
  limit 1
  for update of s;

  if v_id is null then
    -- Cyber US2: at most 20 new unplanned sessions per user per 24 h (joining a teammate's one does not count).
    if (select count(*) from public.team_sessions s
        where s.unplanned and s.created_by = v_uid and s.created_at > now() - interval '24 hours') >= 20 then
      raise exception 'TOO_MANY_SESSIONS' using errcode = '54000';
    end if;
    insert into public.team_sessions (
      group_id, status, responsible_user_ids, queue_filter, started_at, ended_at,
      event_kind, event_starts_at, event_ends_at, unplanned, created_by
    ) values (
      p_group_id, case when v_live then 'live' else 'ended' end, array[v_uid], p_kind, p_started_at, v_end,
      p_kind, p_started_at, coalesce(v_end, p_started_at), true, v_uid
    )
    returning id into v_id;
  elsif v_creator is distinct from v_uid and not (v_uid = any (v_resp))
        and not private.played_unplanned_game(v_id, v_ids, v_uid, p_group_id) then
    -- Cyber US2: a shared match id cited by someone not proved to have played it joins nothing.
    return v_id;
  else
    update public.team_sessions s set
      responsible_user_ids = case when v_uid = any (s.responsible_user_ids) then s.responsible_user_ids
                                  else array_append(s.responsible_user_ids, v_uid) end,
      started_at = least(coalesce(s.started_at, p_started_at), p_started_at),
      event_starts_at = least(coalesce(s.event_starts_at, p_started_at), p_started_at),
      ended_at = case when s.status = 'ended' and v_end is not null then greatest(coalesce(s.ended_at, v_end), v_end) else s.ended_at end,
      event_ends_at = greatest(coalesce(s.event_ends_at, p_started_at), coalesce(v_end, p_started_at))
    where s.id = v_id;
  end if;

  insert into public.team_session_games (session_id, match_id, reported_by)
  select v_id, m, v_uid from unnest(v_ids) as u(m)
  on conflict (session_id, match_id) do nothing;

  return v_id;
end;
$$;
revoke all on function public.create_unplanned_team_session(uuid, text, text[], timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.create_unplanned_team_session(uuid, text, text[], timestamptz, timestamptz, boolean) to authenticated;

-- 3. Ending ----------------------------------------------------------------------------------------------------------

create or replace function public.end_unplanned_team_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.team_sessions;
begin
  select * into v_row from public.team_sessions s where s.id = p_session_id for update;
  if v_uid is null or v_row.id is null or private.group_role(v_row.group_id, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not v_row.unplanned then
    raise exception 'NOT_UNPLANNED' using errcode = '22023';
  end if;
  if v_row.created_by is distinct from v_uid and not (v_uid = any (v_row.responsible_user_ids))
     and not private.can_manage_unplanned(v_row.group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.status = 'ended' then
    return false;
  end if;
  update public.team_sessions s set status = 'ended', ended_at = now(), event_ends_at = now() where s.id = p_session_id;
  return true;
end;
$$;
revoke all on function public.end_unplanned_team_session(uuid) from public, anon;
grant execute on function public.end_unplanned_team_session(uuid) to authenticated;

-- 4. Back to a solo session -----------------------------------------------------------------------------------------

create or replace function public.revert_unplanned_team_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.team_sessions;
  v_staff boolean;
begin
  select * into v_row from public.team_sessions s where s.id = p_session_id for update;
  if v_uid is null or v_row.id is null or private.group_role(v_row.group_id, v_uid) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not v_row.unplanned then
    raise exception 'NOT_UNPLANNED' using errcode = '22023';
  end if;
  v_staff := private.can_manage_unplanned(v_row.group_id, v_uid);
  if v_row.created_by is distinct from v_uid and not v_staff then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- Cyber US1: others' work on it (another responsible, a review or feedback by someone else): the staff only.
  if not v_staff and (
       exists (select 1 from unnest(v_row.responsible_user_ids) as r(u) where r.u is distinct from v_uid)
    or exists (select 1 from public.team_session_reviews r where r.session_id = p_session_id and r.recorded_by is distinct from v_uid)
    or exists (select 1 from public.team_session_feedback f where f.session_id = p_session_id and f.user_id <> v_uid)
  ) then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  delete from public.team_sessions s where s.id = p_session_id;
  return true;
end;
$$;
revoke all on function public.revert_unplanned_team_session(uuid) from public, anon;
grant execute on function public.revert_unplanned_team_session(uuid) to authenticated;
