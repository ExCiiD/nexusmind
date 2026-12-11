-- Rollback of 20261211100200_group_link_unconfirmed_purge.sql. Re-runnable. Accounts already deleted stay deleted.
begin;
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from cron.job where jobname = 'group-link-unconfirmed-purge') then
    perform cron.unschedule('group-link-unconfirmed-purge');
  end if;
end
$cron$;
drop function if exists private.run_group_link_purge();
drop function if exists private.purge_unconfirmed_group_link_accounts(timestamptz);
drop function if exists private.group_link_unconfirmed_accounts(timestamptz);
drop function if exists private.group_link_purge_enabled();
commit;
