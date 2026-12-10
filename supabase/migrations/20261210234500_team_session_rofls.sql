-- Team .rofl replays (10/12/2026, DECISIONS 10/12 « Replays .rofl d'équipe », report docs/prod/RAPPORT_ROFL_EQUIPE_10-12.md).
-- WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable. Rollback: supabase/rollback/20261210234500_rollback.sql.
-- No Realtime publication.
--
-- After each game of a team session (planned or unplanned), the app of the session's designated responsible downloads
-- the replay from its League client (only when the responsible turned the setting on, OFF by default) and stores the
-- file AS IT IS here (Cyber RF2: never modified; the players' puuids it holds are already in the session game's
-- match_json, readable by the group); the coach launches it from the session sheet.
-- A replay only plays on the patch it was recorded on: the apps delete it once a newer client is seen,
-- and the server purge (20261210234600, Edge Function team-rofl-purge) deletes it after 30 days or at the next patch,
-- with the files of deleted games and groups (Storage API: a SQL delete on storage.objects leaves the file behind).
--
-- Table team_session_rofls: one row per session game (the file's hash, size, game version, patch, uploader).
--   read:   any member of the group (the sheet shows whether a replay exists and its patch);
--   (Cyber RF1: every branch for a responsible, an assistant coach or the uploader also asks that the caller is STILL a
--   member of the group: leaving the group does not empty responsible_user_ids.)
--   insert: the uploader is the caller, a responsible of that session or a session manager of the group; the game
--           belongs to the session and the match id is the game's; at most 40 replays per group (~1.2 GB at 30 MB);
--   update: none (a replay is immutable: delete then insert);
--   delete: the uploader or a session manager of the group.
-- Bucket team-rofls, PRIVATE, 60 MB per file, application/octet-stream. Path <group_id>/<session_game_id>.rofl.
--   insert: only the path of a row the caller uploaded (no update policy: never overwritten, Storage upsert refused);
--   select: session managers, the group's assistant coaches, the responsibles of that session, the uploader;
--   delete: session managers of the group (orphans included) or the uploader.
-- Cost: ~20 MB per game. A team playing 20 games a week keeps ~0.8 GB at most (purge at the next patch, ~2 weeks);
-- the 40-file cap bounds a group at 2.4 GB in the worst case (60 MB files). Inside the plan's included storage.

create table if not exists public.team_session_rofls (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  session_id uuid not null references public.team_sessions(id) on delete cascade,
  session_game_id uuid not null unique references public.team_session_games(id) on delete cascade,
  match_id text not null check (match_id ~ '^[A-Z0-9]{2,6}_[0-9]{6,13}$'),
  game_version text not null check (game_version ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,5}\.[0-9]{1,6}$'),
  patch text not null check (patch ~ '^[0-9]{1,3}\.[0-9]{1,3}$'),
  size_bytes bigint not null check (size_bytes between 262144 and 62914560),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint team_session_rofls_patch_of_version check (game_version like patch || '.%')
);
create index if not exists team_session_rofls_group_idx on public.team_session_rofls(group_id);
create index if not exists team_session_rofls_session_idx on public.team_session_rofls(session_id);

alter table public.team_session_rofls enable row level security;
revoke all on public.team_session_rofls from anon;
grant select, insert, delete on public.team_session_rofls to authenticated;

-- The caller may store the replay of this session game: responsible of the session, or session manager of the group;
-- the game is the session's and carries this match id; the group's session is the row's group; under 40 replays.
create or replace function private.can_store_team_rofl(p_group uuid, p_session uuid, p_game uuid, p_match text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- Cyber RF1: still a member of the group (leaving it does not empty responsible_user_ids).
  select (select auth.uid()) is not null
    and private.group_role(p_group) is not null
    and exists (
      select 1 from public.team_sessions s
      join public.team_session_games g on g.session_id = s.id
      where s.id = p_session and s.group_id = p_group and g.id = p_game and g.match_id = p_match
        and ((select auth.uid()) = any (s.responsible_user_ids) or private.can_manage_session(s.group_id))
    )
    and (select count(*) from public.team_session_rofls r where r.group_id = p_group) < 40
$$;
revoke all on function private.can_store_team_rofl(uuid, uuid, uuid, text) from public, anon;
grant execute on function private.can_store_team_rofl(uuid, uuid, uuid, text) to authenticated;

-- Cyber RF5: the 40-per-group cap made atomic (two concurrent inserts both passed the policy's count).
create or replace function private.team_rofl_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('team_rofl:' || new.group_id::text));
  if (select count(*) from public.team_session_rofls r where r.group_id = new.group_id) >= 40 then
    raise exception 'TEAM_ROFL_QUOTA' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.team_rofl_quota() from public, anon, authenticated;
drop trigger if exists team_session_rofls_quota on public.team_session_rofls;
create trigger team_session_rofls_quota before insert on public.team_session_rofls
  for each row execute function private.team_rofl_quota();

drop policy if exists team_session_rofls_read on public.team_session_rofls;
create policy team_session_rofls_read on public.team_session_rofls
  for select to authenticated using (private.group_role(group_id) is not null);

drop policy if exists team_session_rofls_insert on public.team_session_rofls;
create policy team_session_rofls_insert on public.team_session_rofls
  for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and private.can_store_team_rofl(group_id, session_id, session_game_id, match_id));

drop policy if exists team_session_rofls_delete on public.team_session_rofls;
create policy team_session_rofls_delete on public.team_session_rofls
  for delete to authenticated
  using (uploaded_by = (select auth.uid()) or private.can_manage_session(group_id));

-- ── Bucket ──────────────────────────────────────────────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-rofls', 'team-rofls', false, 62914560, array['application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = 62914560, allowed_mime_types = array['application/octet-stream'];

-- The row an object path names (« <group>/<session_game>.rofl », canonical lowercase uuids), or nothing.
-- Cyber RF6: a strict regex (8-4-4-4-12, lowercase) instead of a cast inside an exception block (one sub-transaction
-- per listed object); the casts sit behind CASE, so they only ever see a canonical uuid.
create or replace function private.team_rofl_of_path(p_name text)
returns table (group_id uuid, session_id uuid, uploaded_by uuid, game_group uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with p as (
    select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.rofl$'
      then split_part(p_name, '/', 1)::uuid end as g,
      case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.rofl$'
      then left(split_part(p_name, '/', 2), 36)::uuid end as game
  )
  select r.group_id, r.session_id, r.uploaded_by, p.g
  from p
  left join public.team_session_rofls r on r.session_game_id = p.game and r.group_id = p.g
  where p.g is not null
$$;
revoke all on function private.team_rofl_of_path(text) from public, anon;
grant execute on function private.team_rofl_of_path(text) to authenticated;

create or replace function private.can_write_team_rofl_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- Cyber RF1: the uploader must still be a member of the group.
  select exists (select 1 from private.team_rofl_of_path(p_name) x
    where x.uploaded_by = (select auth.uid()) and private.group_role(x.group_id) is not null)
$$;

create or replace function private.can_read_team_rofl_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.team_rofl_of_path(p_name) x
    left join public.team_sessions s on s.id = x.session_id
    where private.can_manage_session(x.game_group)
      -- Cyber RF1: the uploader, the assistant coaches and the session's responsibles only while still members.
      or (x.group_id is not null and private.group_role(x.group_id) is not null and (
        x.uploaded_by = (select auth.uid())
        or private.is_assistant_coach(x.group_id)
        or (select auth.uid()) = any (coalesce(s.responsible_user_ids, '{}'))
      ))
  )
$$;
-- (Session managers also see an orphan file, whose row went with its game: Postgres applies the select policy to a
-- delete that filters on the name, so they could not purge it otherwise.)

-- Orphans (the row went with its game) stay deletable by the group's session managers.
create or replace function private.can_delete_team_rofl_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.team_rofl_of_path(p_name) x
    where x.uploaded_by = (select auth.uid()) or private.can_manage_session(x.game_group)
  )
$$;
revoke all on function private.can_write_team_rofl_object(text) from public, anon;
revoke all on function private.can_read_team_rofl_object(text) from public, anon;
revoke all on function private.can_delete_team_rofl_object(text) from public, anon;
grant execute on function private.can_write_team_rofl_object(text) to authenticated;
grant execute on function private.can_read_team_rofl_object(text) to authenticated;
grant execute on function private.can_delete_team_rofl_object(text) to authenticated;

drop policy if exists "team rofls: uploader stores" on storage.objects;
create policy "team rofls: uploader stores" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'team-rofls' and private.can_write_team_rofl_object(name));

drop policy if exists "team rofls: staff reads" on storage.objects;
create policy "team rofls: staff reads" on storage.objects
  for select to authenticated
  using (bucket_id = 'team-rofls' and private.can_read_team_rofl_object(name));

drop policy if exists "team rofls: staff deletes" on storage.objects;
create policy "team rofls: staff deletes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'team-rofls' and private.can_delete_team_rofl_object(name));
