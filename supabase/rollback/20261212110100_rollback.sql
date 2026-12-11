-- Rollback of 20261212110100_draft_series_purge.sql. Re-runnable. Run the rollback of 20261212110400 first (or after,
-- both are harmless in any order). What was deleted does not come back.
begin;
drop function if exists public.run_draft_series_purge(timestamptz);
drop function if exists private.draft_series_purge_enabled();
commit;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('draft-series-purge');
  end if;
exception when others then
  null;
end
$cron$;
