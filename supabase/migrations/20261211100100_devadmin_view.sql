-- 11/12/2026 (DECISIONS 10/12, « Compte DevAdmin »). NOT APPLIED: Cyber review, then the user's go.
-- Rollback: supabase/rollback/20261211100100_rollback.sql. Tests: scripts/test-devadmin-view.mjs.
--
-- An app admin (public.app_admins) opens any group in a « DevAdmin » view, as a coach, an analyst, a player or a
-- manager, without being a member, and sees what that role sees. Nothing is written while the view is open:
--   - READS: the membership helpers the policies use (group_role, has_group_role, coach_level_of,
--     can_read_player_table) answer for the admin as if they held the chosen role in the opened
--     group, but ONLY inside a read-only transaction (PostgREST runs GET / HEAD requests read-only; the app sends
--     every request of the view as GET, RPC included). In a read-write transaction the admin is what they really are
--     (in most groups: nobody), so no write policy and no definer function lets them write through the view.
--     Wellbeing is never readable in a view (Cyber DA1, GDPR art. 9). Helpers that read group_members directly (others than these four) see no seat: the admin sees less, never more.
--   - WRITES: while a view is open, every insert / update / delete made with the admin's token on a public table is
--     refused (statement trigger private.devadmin_guard, also inside definer functions, so no notification, no
--     Discord post, nothing that a write would set off; the admin's real groups included). The view ends after 2 h,
--     or with devadmin_close(). The admin's own app data is not sent meanwhile either (the app's network lock).
--   - LOG: each opening is kept in private.devadmin_access_log (admin, group, role, time), read by the admin only, for
--     12 months (older rows are deleted at each opening).
--   - MFA (Cyber DA2): devadmin_groups, devadmin_open and the view itself need a session at aal2 (TOTP verified).
-- Tables created after this migration get the guard with: select private.devadmin_guard_all();
-- Every definer function pins search_path = ''. Re-runnable.

-- 1. The open view and the log ---------------------------------------------------------------------------------------

create table if not exists private.devadmin_sessions (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  group_id    uuid not null references public.groups (id) on delete cascade,
  view_role   text not null check (view_role in ('coach', 'analyst', 'player', 'manager')),
  opened_at   timestamptz not null default now(),
  expires_at  timestamptz not null
);
create table if not exists private.devadmin_access_log (
  id          bigint generated always as identity primary key,
  admin_id    uuid not null references auth.users (id) on delete cascade,
  group_id    uuid,
  group_name  text,
  view_role   text not null,
  opened_at   timestamptz not null default now()
);
create index if not exists devadmin_access_log_admin_idx on private.devadmin_access_log (admin_id, opened_at desc);
revoke all on private.devadmin_sessions from public, anon, authenticated;
revoke all on private.devadmin_access_log from public, anon, authenticated;

/** Cyber DA2: the session passed a second factor (TOTP). */
create or replace function private.devadmin_mfa_ok()
returns boolean language sql stable set search_path = ''
as $$ select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' $$;
revoke all on function private.devadmin_mfa_ok() from public, anon;
grant execute on function private.devadmin_mfa_ok() to authenticated;

/** The role the caller views p_group as: only for an admin with an open view of that group, in a read-only transaction. */
create or replace function private.devadmin_view(p_group uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select s.view_role from private.devadmin_sessions s
   where current_setting('transaction_read_only', true) = 'on'
     and s.user_id = (select auth.uid()) and s.group_id = p_group and s.expires_at > now()
     and exists (select 1 from public.app_admins a where a.user_id = s.user_id)
     and private.devadmin_mfa_ok()
$$;
revoke all on function private.devadmin_view(uuid) from public, anon;
grant execute on function private.devadmin_view(uuid) to authenticated;

-- 2. The helpers, with the view (each keeps its body, then the view's branch) -----------------------------------------

create or replace function private.group_role(p_group uuid, p_user uuid default auth.uid())
returns text language sql stable security definer set search_path = ''
as $$
  select coalesce(
    case when p_user = (select auth.uid()) then private.devadmin_view(p_group) end,
    (select role from public.group_members where group_id = p_group and user_id = p_user))
$$;

create or replace function private.has_group_role(p_group uuid, p_roles text[], p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = ''
as $$
  select case
    when p_user = (select auth.uid()) and private.devadmin_view(p_group) is not null
      then private.devadmin_view(p_group) = any(p_roles)
    else exists (
      select 1 from public.group_members
      where group_id = p_group and user_id = p_user
        and (role = any(p_roles) or staff_roles && p_roles))
  end
$$;

-- The coach view is a head coach.
create or replace function private.coach_level_of(p_group uuid, p_user uuid default auth.uid())
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when p_user = (select auth.uid()) and private.devadmin_view(p_group) is not null
      then case when private.devadmin_view(p_group) = 'coach' then 'head' end
    else (select case when m.role = 'coach' or 'coach' = any (coalesce(m.staff_roles, '{}')) then coalesce(m.coach_level, 'head') end
            from public.group_members m where m.group_id = p_group and m.user_id = p_user)
  end
$$;

create or replace function private.can_read_player_table(p_owner uuid, p_table text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.group_members viewer
    join public.group_members owner_m on owner_m.group_id = viewer.group_id and owner_m.user_id = p_owner
    left join public.group_sharing s on s.group_id = viewer.group_id and s.user_id = p_owner
    where viewer.user_id = auth.uid()
      and viewer.user_id <> p_owner
      and (
        (p_table in ('Session', 'Game', 'Review', 'Mistake', 'MistakeTag', 'Recording', 'Bookmark', 'ExternalReview')
          and (viewer.role = any(array['owner', 'coach', 'analyst']) or viewer.staff_roles && array['coach', 'analyst'])
          and coalesce(s.share_reviews, true))
        or (p_table in ('Assessment', 'AssessmentScore', 'StatsSnapshot', 'Badge', 'Account', 'CoachingExperiment')
          and (viewer.role = any(array['owner', 'coach', 'analyst']) or viewer.staff_roles && array['coach', 'analyst'])
          and coalesce(s.share_stats, true))
        or (p_table in ('Team', 'TeamMember', 'ChampionPoolEntry', 'DraftPrep', 'CustomGame')
          and (viewer.role = any(array['owner', 'coach', 'analyst', 'manager']) or viewer.staff_roles && array['coach', 'analyst', 'manager'])
          and s.share_team is true)
      )
  ) or exists (
    -- The DevAdmin view: the same rules, the viewer's role being the view's.
    select 1
    from private.devadmin_sessions d
    join public.group_members owner_m on owner_m.group_id = d.group_id and owner_m.user_id = p_owner
    left join public.group_sharing s on s.group_id = d.group_id and s.user_id = p_owner
    where d.user_id = (select auth.uid()) and private.devadmin_view(d.group_id) is not null
      and d.user_id <> p_owner
      and (
        (p_table in ('Session', 'Game', 'Review', 'Mistake', 'MistakeTag', 'Recording', 'Bookmark', 'ExternalReview')
          and d.view_role in ('coach', 'analyst') and coalesce(s.share_reviews, true))
        or (p_table in ('Assessment', 'AssessmentScore', 'StatsSnapshot', 'Badge', 'Account', 'CoachingExperiment')
          and d.view_role in ('coach', 'analyst') and coalesce(s.share_stats, true))
        or (p_table in ('Team', 'TeamMember', 'ChampionPoolEntry', 'DraftPrep', 'CustomGame')
          and d.view_role in ('coach', 'analyst', 'manager') and s.share_team is true)
      )
  )
$$;

-- Cyber DA1 (GDPR art. 9): private.can_read_wellbeing is NOT given a DevAdmin branch. A player shares their wellbeing
-- with their group's staff, not with Ascend: no view, whatever its role, reads a check-in (the app says so in its place).

-- 3. Nothing written while a view is open ----------------------------------------------------------------------------

create or replace function private.devadmin_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Cyber DA3: the trigger on storage.objects can outlive the feature (it cannot be dropped without owning the table):
  -- without the sessions table, everything goes through. Never null for a row trigger (null would cancel the write);
  -- for a statement trigger (the case here) the value is ignored.
  if to_regclass('private.devadmin_sessions') is null then return coalesce(new, old); end if;
  if (select auth.uid()) is not null
     and exists (select 1 from private.devadmin_sessions where user_id = (select auth.uid()) and expires_at > now()) then
    raise exception 'DEVADMIN_READ_ONLY' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function private.devadmin_guard() from public, anon, authenticated;

/** Puts the guard on every table of the public schema (re-runnable; for tables created later too). */
create or replace function private.devadmin_guard_all()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  n integer := 0;
begin
  for t in select c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
            where ns.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition loop
    execute format('drop trigger if exists devadmin_guard on public.%I', t.relname);
    execute format('create trigger devadmin_guard before insert or update or delete on public.%I '
                || 'for each statement execute function private.devadmin_guard()', t.relname);
    n := n + 1;
  end loop;
  if to_regclass('storage.objects') is not null then
    -- Cyber DA3 (checked in production 11/12: postgres holds TRIGGER on storage.objects, owned by
    -- supabase_storage_admin). Should a platform change ever refuse it, the migration stops here with a clear message
    -- and nothing of it is applied (one transaction), instead of an unclear failure or a half-guarded schema.
    -- DROP TRIGGER needs ownership (we do not own storage.objects): never dropped, created only when missing. After a
    -- rollback it stays, its function made a no-op; a re-run finds it and only gives the function its body back.
    begin
      if not exists (select 1 from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'devadmin_guard') then
        execute 'create trigger devadmin_guard before insert or update or delete on storage.objects '
             || 'for each statement execute function private.devadmin_guard()';
      end if;
    exception when insufficient_privilege then
      raise exception 'DEVADMIN_GUARD_STORAGE_REFUSED: the migration role (%) may not create a trigger on storage.objects; nothing applied. Check has_table_privilege(current_user, ''storage.objects'', ''TRIGGER'').', current_user
        using errcode = '42501';
    end;
  end if;
  return n;
end;
$$;
revoke all on function private.devadmin_guard_all() from public, anon, authenticated;
select private.devadmin_guard_all();

-- 4. What the app calls (admins only) ----------------------------------------------------------------------------------

-- Every group, to pick one.
create or replace function public.devadmin_groups()
returns table (id uuid, name text, kind text, members integer, logo_url text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_app_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not private.devadmin_mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
  return query
    select g.id, g.name, g.kind, (select count(*)::integer from public.group_members m where m.group_id = g.id), g.logo_url
      from public.groups g order by g.name;
end;
$$;
revoke all on function public.devadmin_groups() from public, anon;
grant execute on function public.devadmin_groups() to authenticated;

-- Opens (or switches) the view: one open view per admin, 2 hours; the opening is logged.
create or replace function public.devadmin_open(p_group uuid, p_role text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_expires timestamptz := now() + interval '2 hours';
begin
  if v_uid is null or not private.is_app_admin(v_uid) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not private.devadmin_mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
  if p_role is null or p_role not in ('coach', 'analyst', 'player', 'manager') then
    raise exception 'INVALID_ROLE' using errcode = '22023';
  end if;
  select name into v_name from public.groups where id = p_group;
  if v_name is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  insert into private.devadmin_sessions (user_id, group_id, view_role, opened_at, expires_at)
  values (v_uid, p_group, p_role, now(), v_expires)
  on conflict (user_id) do update set group_id = excluded.group_id, view_role = excluded.view_role,
    opened_at = excluded.opened_at, expires_at = excluded.expires_at;
  insert into private.devadmin_access_log (admin_id, group_id, group_name, view_role) values (v_uid, p_group, v_name, p_role);
  -- Kept 12 months (privacy policy).
  delete from private.devadmin_access_log where opened_at < now() - interval '12 months';
  return jsonb_build_object('groupId', p_group, 'groupName', v_name, 'role', p_role, 'expiresAt', v_expires);
end;
$$;
revoke all on function public.devadmin_open(uuid, text) from public, anon;
grant execute on function public.devadmin_open(uuid, text) to authenticated;

-- Closes my view (nothing to do when none is open; anyone may call it for themselves).
create or replace function public.devadmin_close()
returns void
language sql
volatile
security definer
set search_path = ''
as $$ delete from private.devadmin_sessions where user_id = (select auth.uid()) $$;
revoke all on function public.devadmin_close() from public, anon;
grant execute on function public.devadmin_close() to authenticated;

-- My open view, if any (the app comes back to it after a restart).
create or replace function public.devadmin_session()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('groupId', s.group_id, 'groupName', g.name, 'role', s.view_role, 'expiresAt', s.expires_at)
    from private.devadmin_sessions s join public.groups g on g.id = s.group_id
   where s.user_id = (select auth.uid()) and s.expires_at > now() and private.is_app_admin()
$$;
revoke all on function public.devadmin_session() from public, anon;
grant execute on function public.devadmin_session() to authenticated;

-- My access log (an admin reads their own openings only).
create or replace function public.devadmin_access_log(p_limit integer default 100)
returns table (group_id uuid, group_name text, view_role text, opened_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_app_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
    select l.group_id, l.group_name, l.view_role, l.opened_at from private.devadmin_access_log l
     where l.admin_id = (select auth.uid())
     order by l.opened_at desc limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;
revoke all on function public.devadmin_access_log(integer) from public, anon;
grant execute on function public.devadmin_access_log(integer) to authenticated;
