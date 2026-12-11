-- Rollback of 20261211150000_admin_access_requests.sql. Re-runnable.
-- The three admin functions go. The columns handled_at, handled_by and invite_link_id are dropped too: the record of who
-- handled which request and which link was made for it is lost, the requests and their status stay. Invite links already
-- made stay as they are (access_invite_links). create_access_invite_link and create_access_invite get back their former
-- bodies (20261202170000 and 20261119165525), without the second factor.
begin;
drop function if exists public.admin_invite_access_request(uuid, integer);
drop function if exists public.admin_set_access_request_status(uuid, text);
drop function if exists public.admin_access_requests(text);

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
  t := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.access_invite_links (token_hash, created_by, note, expires_at)
  values (encode(extensions.digest(t, 'sha256'), 'hex'), auth.uid(), nullif(left(trim(p_note), 200), ''),
          now() + make_interval(days => least(greatest(coalesce(p_days, 14), 1), 30)));
  return t;
end;
$$;
revoke all on function public.create_access_invite_link(text, integer) from public, anon;
grant execute on function public.create_access_invite_link(text, integer) to authenticated;

create or replace function public.create_access_invite(p_email text default null, p_days int default 14, p_max_uses int default 1, p_note text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare c text;
begin
  if not private.is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  c := private.random_code(12);
  insert into public.access_invites (code, email, note, expires_at, max_uses)
  values (c, nullif(lower(trim(p_email)), ''), left(p_note, 200),
          now() + make_interval(days => least(greatest(p_days, 1), 90)), least(greatest(p_max_uses, 1), 100));
  return c;
end;
$$;
revoke all on function public.create_access_invite(text, int, int, text) from public, anon;
grant execute on function public.create_access_invite(text, int, int, text) to authenticated;

drop function if exists private.make_access_invite_link(text, integer);
drop function if exists private.invite_admin_check();
alter table public.access_requests drop column if exists invite_link_id;
alter table public.access_requests drop column if exists handled_by;
alter table public.access_requests drop column if exists handled_at;
commit;
