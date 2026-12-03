-- Single-use invite links (docs/prod/LIEN_INVITATION.md, 02/12/2026). NOT APPLIED: Cyber review, then the user's go.
--
-- A link https://asc3nd.app/invite#<token> grants one account creation (e-mail + password), then is spent.
-- Only sha256(token) is stored; the token in clear exists once, in the creator's clipboard. Same rights as access
-- codes (app admins, public.create_access_invite), plus a quota of pending links per admin.
-- Re-runnable: create … if not exists / create or replace.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.access_invite_links (
  id          uuid primary key default gen_random_uuid(),
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note        text check (note is null or length(note) <= 200),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked     boolean not null default false,
  used_at     timestamptz,
  used_by     uuid references auth.users (id) on delete set null
);
create index if not exists access_invite_links_creator_idx on public.access_invite_links (created_by, created_at desc);
alter table public.access_invite_links enable row level security;

-- The creator lists their own links (the hash column is never selected by the app). No insert / update / delete
-- policy: every write goes through the functions below.
drop policy if exists access_invite_links_read_own on public.access_invite_links;
create policy access_invite_links_read_own on public.access_invite_links for select to authenticated
  using (created_by = (select auth.uid()) and private.is_app_admin());
-- Cyber IN2: no direct access for anon at all; an admin reads the columns of their list only, never token_hash.
revoke all on public.access_invite_links from anon, authenticated;
grant select (id, created_by, note, created_at, expires_at, revoked, used_at, used_by) on public.access_invite_links to authenticated;

/** Pending links an admin may hold at once. */
create or replace function private.invite_link_quota() returns integer language sql immutable as $$ select 20 $$;

-- A new link: the token is returned once (the caller copies the link); only its sha256 is kept.
create or replace function public.create_access_invite_link(p_note text default null, p_days integer default 14)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  t text;
  pending integer;
begin
  if not private.is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select count(*) into pending from public.access_invite_links
   where created_by = auth.uid() and used_at is null and not revoked and expires_at > now();
  if pending >= private.invite_link_quota() then raise exception 'quota' using errcode = 'P0001'; end if;
  -- 32 random bytes, base64url without padding: 43 characters, 256 bits.
  t := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.access_invite_links (token_hash, created_by, note, expires_at)
  values (encode(extensions.digest(t, 'sha256'), 'hex'), auth.uid(), nullif(left(trim(p_note), 200), ''),
          now() + make_interval(days => least(greatest(coalesce(p_days, 14), 1), 30)));
  return t;
end;
$$;
revoke all on function public.create_access_invite_link(text, integer) from public, anon;
grant execute on function public.create_access_invite_link(text, integer) to authenticated;

-- Revoke one of my pending links (a used one stays as it is).
create or replace function public.revoke_access_invite_link(p_id uuid)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  with r as (
    update public.access_invite_links set revoked = true
     where id = p_id and created_by = auth.uid() and used_at is null and private.is_app_admin()
    returning 1
  )
  select exists (select 1 from r)
$$;
revoke all on function public.revoke_access_invite_link(uuid) from public, anon;
grant execute on function public.revoke_access_invite_link(uuid) to authenticated;

-- The status of ONE link, by the hash of its token (the site's page, with the publishable key). It says nothing about
-- any other invite; a revoked or unknown link is 'invalid' (fail closed).
create or replace function public.invite_link_status(p_token_hash text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then 'invalid'
    else coalesce((
      select case
        when l.revoked then 'invalid'
        when l.used_at is not null then 'used'
        when l.expires_at <= now() then 'expired'
        else 'valid'
      end
      from public.access_invite_links l where l.token_hash = p_token_hash
    ), 'invalid')
  end
$$;
revoke all on function public.invite_link_status(text) from public;
grant execute on function public.invite_link_status(text) to anon, authenticated;

-- Atomic consumption (the redeem-invite-link Edge Function only, service role): one update that only matches a link
-- still unused, not revoked, not expired. Two clicks at once: one gets the id, the other null.
create or replace function public.claim_invite_link(p_token_hash text)
returns uuid
language sql
volatile
security definer
set search_path = ''
as $$
  update public.access_invite_links set used_at = now()
   where token_hash = p_token_hash and used_at is null and not revoked and expires_at > now()
  returning id
$$;
revoke all on function public.claim_invite_link(text) from public, anon, authenticated;
grant execute on function public.claim_invite_link(text) to service_role;

-- The account could not be created after the claim (e-mail already registered, Auth error): the link is free again.
create or replace function public.release_invite_link(p_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$ update public.access_invite_links set used_at = null where id = p_id and used_by is null $$;
revoke all on function public.release_invite_link(uuid) from public, anon, authenticated;
grant execute on function public.release_invite_link(uuid) to service_role;

-- The account created: recorded on the link (the creator's list shows « utilisé »).
create or replace function public.bind_invite_link_user(p_id uuid, p_user uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$ update public.access_invite_links set used_by = p_user where id = p_id and used_at is not null $$;
revoke all on function public.bind_invite_link_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.bind_invite_link_user(uuid, uuid) to service_role;
