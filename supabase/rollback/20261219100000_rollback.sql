-- Rollback of 20261219100000_beta_access_claim.sql. Re-runnable.
-- FIRST: switch the hook off in the dashboard (Authentication › Hooks), and REQUIRE_BETA_CLAIM off on the relay
-- (cloudflare/riot-proxy). Dropping the function while the hook still points at it makes every sign-in fail.
begin;

do $rb$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'beta_claim') then
      execute 'revoke execute on function private.beta_claim(uuid) from supabase_auth_admin';
    end if;
    -- usage on schema private is left: harmless without any function or table grant, and it may predate this file.
  end if;
end
$rb$;

drop function if exists public.custom_access_token_hook(jsonb);
drop function if exists private.beta_claim(uuid);

commit;
