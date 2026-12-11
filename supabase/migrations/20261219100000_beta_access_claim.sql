-- 12/12/2026 (DECISIONS 12/12, docs/notes/PLAN_ANTI_COPIE.md § 4.1): the « bêta » mark in the access token.
--
-- private.beta_access (20261211100000) records who came in through the beta gate, but nothing enforced it: the Riot
-- relay accepted any signed-in account (a team-link account refused for lack of room kept full access for ~24 h, and
-- taking someone's access away meant deleting the account). This hook adds a top-level `beta` claim (true / false) to
-- every access token Supabase Auth issues, from private.beta_claim (an entry in private.beta_access, an app admin,
-- or a group membership: see Cyber B1 below). The relay (cloudflare/riot-proxy) refuses a token without `beta: true` once REQUIRE_BETA_CLAIM is on.
--
-- Additive: one function and grants. It does nothing until the hook is switched on in the dashboard
-- (Authentication › Hooks › Customize Access Token (JWT) Claims → postgres function public.custom_access_token_hook).
--
-- Cyber (12/12, docs/AUDIT_SECURITE.md « Revue du plan anti-copie »):
--   - security invoker, run by supabase_auth_admin only: execute revoked from public, anon and authenticated, so it
--     cannot be called over RPC to learn who has access;
--   - it never raises: an error in this hook would block every sign-in and token refresh. Any failure gives
--     `beta: false` (the relay then refuses Riot calls for that account, sign-in still works), and a failure outside
--     that lookup returns the event unchanged;
--   - the claim is written at the top level of the token, never in user_metadata (which the user can write).
--
-- Rollback: supabase/rollback/20261219100000_rollback.sql (switch the hook off in the dashboard FIRST).

-- Cyber B1 (12/12): an account accepted through a TEAM link is never written to private.beta_access (GI1 keeps them
-- out on purpose, and grant_beta_access is only called by redeem-invite and the single invite link). It is in the beta
-- through its group membership: the same rule as the purge of team-link accounts (20261211100200: kept when it has
-- beta access, is an app admin, or belongs to a group). A team-link account refused for lack of room has no
-- membership, so it gets beta: false. private.has_beta_access itself is unchanged.
create or replace function private.beta_claim(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.has_beta_access(p_user)
      or exists (select 1 from public.group_members m where m.user_id = p_user)
$$;
revoke all on function private.beta_claim(uuid) from public, anon, authenticated, service_role;

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_beta boolean := false;
begin
  begin
    v_beta := coalesce(private.beta_claim((event ->> 'user_id')::uuid), false);
  exception when others then
    v_beta := false;
  end;
  return jsonb_set(event, '{claims}', coalesce(event -> 'claims', '{}'::jsonb) || jsonb_build_object('beta', v_beta));
exception when others then
  return event;
end
$$;

comment on function public.custom_access_token_hook(jsonb) is
  'Supabase Auth custom access token hook: adds the top-level claim beta (private.beta_claim). Never raises. '
  'Run by supabase_auth_admin only (20261219100000_beta_access_claim.sql).';

revoke all on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;

-- supabase_auth_admin exists on every Supabase project; the guard keeps the file runnable elsewhere.
do $grants$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'grant usage on schema public to supabase_auth_admin';
    execute 'grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin';
    -- The invoker hook reads access through the security definer function only: no table grant.
    execute 'grant usage on schema private to supabase_auth_admin';
    execute 'grant execute on function private.beta_claim(uuid) to supabase_auth_admin';
  end if;
end
$grants$;

-- Default privileges of public give new functions to anon / authenticated / service_role: take them back here too.
revoke execute on function public.custom_access_token_hook(jsonb) from service_role;
