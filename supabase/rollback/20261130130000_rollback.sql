-- Rollback of 20261130130000_incident_hardening.sql. Re-runnable.
-- The apps read app_flags with readRealtimeSwitch: once the table is gone they get an error, keep Realtime on and
-- carry on (no crash). health() disappears: pause the UptimeRobot monitor first, or it alerts.

do $$
begin
  execute format('alter database %I reset idle_in_transaction_session_timeout', current_database());
end
$$;

select cron.unschedule('cron-history-purge') where exists (select 1 from cron.job where jobname = 'cron-history-purge');
drop function if exists private.purge_cron_history();
drop function if exists public.health();
drop table if exists public.app_flags;
