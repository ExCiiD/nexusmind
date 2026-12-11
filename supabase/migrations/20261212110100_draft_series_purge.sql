-- 12/12/2026 (Drafter Ascend, Cyber review of lots 1 and 2: retention). WRITTEN, NOT APPLIED. Re-runnable.
-- Rollback: supabase/rollback/20261212110100_rollback.sql. Tests: scripts/test-draft-series.mjs.
--
-- The draft room keeps its live data 7 days. In the database a series that was never finished (status still open
-- 7 days after it was created) is abandoned: it is deleted, with its games (cascade). The draft_log rows filed from
-- it keep everything and only lose the link (on delete set null). A series that ended stays as the team's history,
-- like draft_log, and follows the life of its group (on delete cascade from groups).
--
-- Daily pg_cron job, OFF until private.draft_series_purge_enabled() answers true: 20261212110400_draft_series_purge_on.sql
-- turns it on, on the user's go. Returns at once while off.
begin;

create or replace function private.draft_series_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.draft_series_purge_enabled() from public, anon, authenticated;

-- Deletes the abandoned series. Returns how many (p_now is for the tests, the job passes nothing).
create or replace function public.run_draft_series_purge(p_now timestamptz default null)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  if not private.draft_series_purge_enabled() then return 0; end if;
  delete from public.draft_series
   where status = 'open' and created_at < coalesce(p_now, now()) - interval '7 days';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function public.run_draft_series_purge(timestamptz) from public, anon, authenticated;
grant execute on function public.run_draft_series_purge(timestamptz) to service_role;

commit;

-- Scheduled where pg_cron exists (daily, 03:50 UTC, returns at once while off).
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('draft-series-purge', '50 3 * * *', 'select public.run_draft_series_purge()');
  end if;
end
$cron$;
