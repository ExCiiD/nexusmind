-- 11/12/2026 (Cyber follow-up of GI2, AUDIT_SECURITE.md): an account created from a group link whose address was never
-- confirmed within 24 h is deleted (hourly), so that an address taken by someone else (a link passed around) is freed and no
-- dormant account stays. Scheduled hourly, OFF until 20261211100300_group_link_unconfirmed_purge_on.sql (same pattern
-- as the team .rofl purge). Needs 20261211100000_group_invite_links.sql. Re-runnable. Written, NOT applied.
-- Rollback: supabase/rollback/20261211100200_rollback.sql.
--
-- Deleted: an account (auth.users) that
--   - holds a group-link seat waiting for its confirmation since more than 24 h (group_invite_link_joins: user_id set,
--     joined_at null, claimed_at older than 24 h), and
--   - has never confirmed its address (email_confirmed_at null), and
--   - came in through nothing else: no beta access (private.beta_access), not an app admin, no group membership, no
--     other seat that joined.
-- Its waiting seat rows go first. Nothing else is ever deleted (an account that confirmed late, joined a group, or
-- redeemed an access code meanwhile stays). Checked in production 11/12 (read-only): postgres may delete from auth.users.
begin;

create or replace function private.group_link_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.group_link_purge_enabled() from public, anon, authenticated;

/** The accounts the purge would delete at p_now (also what the tests read). */
create or replace function private.group_link_unconfirmed_accounts(p_now timestamptz default now())
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select distinct j.user_id
    from public.group_invite_link_joins j
    join auth.users u on u.id = j.user_id
   where j.joined_at is null
     and j.claimed_at < p_now - interval '24 hours'
     and u.email_confirmed_at is null
     and not exists (select 1 from private.beta_access b where b.user_id = u.id)
     and not exists (select 1 from public.app_admins a where a.user_id = u.id)
     and not exists (select 1 from public.group_members m where m.user_id = u.id)
     and not exists (select 1 from public.group_invite_link_joins k where k.user_id = u.id and k.joined_at is not null)
$$;
revoke all on function private.group_link_unconfirmed_accounts(timestamptz) from public, anon, authenticated;

/** Deletes them; returns how many accounts. */
create or replace function private.purge_unconfirmed_group_link_accounts(p_now timestamptz default now())
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_ids from private.group_link_unconfirmed_accounts(p_now) as id;
  if cardinality(v_ids) = 0 then return 0; end if;
  delete from public.group_invite_link_joins where user_id = any(v_ids) and joined_at is null;
  delete from auth.users where id = any(v_ids) and email_confirmed_at is null;
  return cardinality(v_ids);
end;
$$;
revoke all on function private.purge_unconfirmed_group_link_accounts(timestamptz) from public, anon, authenticated;

/** What pg_cron runs: nothing while OFF. */
create or replace function private.run_group_link_purge()
returns integer language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.group_link_purge_enabled() then return 0; end if;
  return private.purge_unconfirmed_group_link_accounts(now());
end;
$$;
revoke all on function private.run_group_link_purge() from public, anon, authenticated;

-- Every hour at :20 where pg_cron exists (Cyber TA2: an account past its 24 h goes within the hour, not up to a day
-- later). Returns at once while OFF.
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'group-link-unconfirmed-purge') then
      perform cron.unschedule('group-link-unconfirmed-purge');
    end if;
    perform cron.schedule('group-link-unconfirmed-purge', '20 * * * *', 'select private.run_group_link_purge()');
  end if;
end
$cron$;

commit;
