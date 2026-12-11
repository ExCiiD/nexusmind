-- 11/12/2026 (DECISIONS 11/12, « Écran DevAdmin pour les demandes d'accès »). NOT APPLIED: Cyber review, then the user's go.
-- Rollback: supabase/rollback/20261211150000_rollback.sql. Test: scripts/test-admin-access-requests.mjs
--
-- The DevAdmin « Demandes d'accès » tab reads and sorts the beta requests the site form stores in public.access_requests.
-- The table stays closed (RLS on, no policy, every privilege revoked from anon and authenticated, 20261130090000):
-- the tab goes through three definer functions, each of which first checks private.team_link_admin_ok(), that is an
-- app admin (public.app_admins) whose session passed the second factor (aal2), as for the DevAdmin view and the team links.
--   - admin_access_requests(p_status)             the list (newest first, 200 at most) and the count per status
--   - admin_set_access_request_status(id, status) new / invited / declined / spam, with who and when
--   - admin_invite_access_request(id, days)       one single-use invite link for that person, in the same transaction
--                                                 as the move to « invited ». The token is returned once, never stored
--                                                 in clear (only its sha256, by create_access_invite_link).
-- Nothing is sent to the person: the admin copies the link and sends it by the contact the person gave. No e-mail circuit.
--
-- DevAdmin « essai à blanc »: a write made while a DevAdmin view is open is refused by private.devadmin_guard (statement
-- trigger on every public table, access_requests included: the guard was put on it by 20261211100100, and a
-- re-run of private.devadmin_guard_all() below keeps it so). The two writing functions touch the table first, so the
-- refusal is DEVADMIN_READ_ONLY, before any link is made visible. The list is a read: it works inside a view.
--
-- The Discord bot (cloudflare/discord-bot/src/accessRequests.ts) does not look at status: it posts a request once
-- (notified_at) and deletes its own post from day 175. Changing the status leaves the post in the channel until then.
--
-- Cyber review 11/12 (AR1 to AR3): a new link for the same request revokes the earlier one if it was not used (the request keeps
-- invite_link_id), the two functions that make invite codes and links (Settings) now also need the second factor (aal2),
-- and the link note holds the request id, not the Riot ID, which would outlive the 180-day purge of the request.
--
-- Re-runnable. Every definer function pins search_path = ''. No semicolon inside a comment.

alter table public.access_requests add column if not exists handled_at timestamptz;
alter table public.access_requests add column if not exists handled_by uuid references auth.users (id) on delete set null;
alter table public.access_requests add column if not exists invite_link_id uuid references public.access_invite_links (id) on delete set null;

-- 1. The list --------------------------------------------------------------------------------------------------------

create or replace function public.admin_access_requests(p_status text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.team_link_admin_ok() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_status is not null and p_status not in ('new', 'invited', 'declined', 'spam') then
    raise exception 'INVALID_STATUS' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'counts', jsonb_build_object(
      'new',      (select count(*) from public.access_requests where status = 'new'),
      'invited',  (select count(*) from public.access_requests where status = 'invited'),
      'declined', (select count(*) from public.access_requests where status = 'declined'),
      'spam',     (select count(*) from public.access_requests where status = 'spam')),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'riotId', r.riot_id, 'region', r.region, 'mainRole', r.main_role,
        'contactKind', r.contact_kind, 'contact', r.contact, 'message', r.message, 'lang', r.lang,
        'status', r.status, 'createdAt', r.created_at, 'handledAt', r.handled_at) order by r.created_at desc)
      from (select * from public.access_requests
             where p_status is null or status = p_status
             order by created_at desc limit 200) r), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_access_requests(text) from public, anon;
grant execute on function public.admin_access_requests(text) to authenticated;

-- 2. The status ------------------------------------------------------------------------------------------------------

create or replace function public.admin_set_access_request_status(p_id uuid, p_status text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.team_link_admin_ok() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('new', 'invited', 'declined', 'spam') then
    raise exception 'INVALID_STATUS' using errcode = '22023';
  end if;
  -- A declined or spam request keeps no live link: the one made for it, if unused, is revoked.
  if p_status in ('declined', 'spam') then
    update public.access_invite_links set revoked = true
     where used_at is null and not revoked and id = (select invite_link_id from public.access_requests where id = p_id);
  end if;
  -- Back to « new » is allowed (a misclick): it clears who and when.
  update public.access_requests
     set status = p_status,
         handled_at = case when p_status = 'new' then null else now() end,
         handled_by = case when p_status = 'new' then null else (select auth.uid()) end
   where id = p_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  return true;
end;
$$;
revoke all on function public.admin_set_access_request_status(uuid, text) from public, anon;
grant execute on function public.admin_set_access_request_status(uuid, text) to authenticated;

-- 3. The invitation --------------------------------------------------------------------------------------------------

-- The second factor for the two functions of Settings that make codes and links (Cyber AR2). An admin without aal2 gets
-- MFA_REQUIRED (still errcode 42501), anyone else forbidden, as before.
create or replace function private.invite_admin_check()
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not private.devadmin_mfa_ok() then raise exception 'MFA_REQUIRED' using errcode = '42501'; end if;
end;
$$;
revoke all on function private.invite_admin_check() from public, anon, authenticated;

-- Body of 20261202170000, in one place: returns the token and the id of the link (the token is only ever returned once).
create or replace function private.make_access_invite_link(p_note text, p_days integer, out o_token text, out o_id uuid)
returns record language plpgsql volatile security definer set search_path = ''
as $$
declare
  pending integer;
begin
  select count(*) into pending from public.access_invite_links
   where created_by = auth.uid() and used_at is null and not revoked and expires_at > now();
  if pending >= private.invite_link_quota() then raise exception 'quota' using errcode = 'P0001'; end if;
  o_token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.access_invite_links (token_hash, created_by, note, expires_at)
  values (encode(extensions.digest(o_token, 'sha256'), 'hex'), auth.uid(), nullif(left(trim(p_note), 200), ''),
          now() + make_interval(days => least(greatest(coalesce(p_days, 14), 1), 30)))
  returning id into o_id;
end;
$$;
revoke all on function private.make_access_invite_link(text, integer) from public, anon, authenticated;

create or replace function public.create_access_invite_link(p_note text default null, p_days integer default 14)
returns text language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.invite_admin_check();
  return (select o_token from private.make_access_invite_link(p_note, p_days));
end;
$$;
revoke all on function public.create_access_invite_link(text, integer) from public, anon;
grant execute on function public.create_access_invite_link(text, integer) to authenticated;

-- Body of 20261119165525, with the second factor.
create or replace function public.create_access_invite(p_email text default null, p_days int default 14, p_max_uses int default 1, p_note text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare c text;
begin
  perform private.invite_admin_check();
  c := private.random_code(12);
  insert into public.access_invites (code, email, note, expires_at, max_uses)
  values (c, nullif(lower(trim(p_email)), ''), left(p_note, 200),
          now() + make_interval(days => least(greatest(p_days, 1), 90)), least(greatest(p_max_uses, 1), 100));
  return c;
end;
$$;
revoke all on function public.create_access_invite(text, int, int, text) from public, anon;
grant execute on function public.create_access_invite(text, int, int, text) to authenticated;

-- One single-use invite link (14 days by default, 1 to 30) for a request that is « new » or already « invited ». A link
-- made before for this request and not used yet is revoked first (AR1), so only one stays valid. A declined or spam
-- request is refused: the admin first moves it back to « new ». The link's note holds the request id (AR3), never
-- the Riot ID. The quota of pending links per admin applies: its 'quota' error comes back as INVITE_LINK_QUOTA.
create or replace function public.admin_invite_access_request(p_id uuid, p_days integer default 14)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.access_requests%rowtype;
  l record;
begin
  if not private.team_link_admin_ok() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into r from public.access_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if r.status not in ('new', 'invited') then raise exception 'INVALID_STATUS' using errcode = '22023'; end if;
  -- First write: an open DevAdmin view (read-only) is refused here, before a link exists.
  update public.access_requests set status = 'invited', handled_at = now(), handled_by = (select auth.uid()) where id = p_id;
  update public.access_invite_links set revoked = true where id = r.invite_link_id and used_at is null and not revoked;
  begin
    select * into l from private.make_access_invite_link('Demande ' || r.id::text, p_days);
  exception when others then
    if sqlerrm = 'quota' then raise exception 'INVITE_LINK_QUOTA' using errcode = 'P0001'; end if;
    raise;
  end;
  update public.access_requests set invite_link_id = l.o_id where id = p_id;
  return l.o_token;
end;
$$;
revoke all on function public.admin_invite_access_request(uuid, integer) from public, anon;
grant execute on function public.admin_invite_access_request(uuid, integer) to authenticated;

-- Keeps the DevAdmin guard on every public table, access_requests included (re-runnable).
select private.devadmin_guard_all();
