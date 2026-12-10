-- Scouting et dossiers adverses conservés 1 mois (DECISIONS 07/12/2026, answer to Cyber's open question; privacy
-- policy § 7): opposing teams scouted by the staff (public.team_scouting, with their roster rows in public.team_rosters
-- and those rows' champion pools) and the opponent dossiers (public.opponent_dossiers) are deleted 1 month after
-- their last activity. Re-runnable. Written, NOT applied: Cyber review, PGlite test (scripts/test-scouting-purge.mjs),
-- then the user's go.
--
-- Last activity:
--   - a scouted team: its last edit (updated_at), the last edit of its roster rows, and the time of the last scrim
--     planned against it (scrims.opponent_scouting_id: a scrim still to come keeps it until a month after it);
--   - a dossier: its last edit, publication or snapshot (updated_at, published_at, snapshot_at).
-- What goes with a scouted team: its roster rows (team_rosters.scouting_id, on delete cascade) and their pools;
-- drafts and scrims that named it keep everything but the link (on delete set null).
--
-- Daily pg_cron job, OFF until private.scouting_purge_enabled() answers true: 20261207170100_scouting_purge_on.sql
-- turns it on, applied together with this one and the privacy policy that announces it. Returns at once while off.
begin;

create or replace function private.scouting_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.scouting_purge_enabled() from public, anon, authenticated;

-- Deletes what had no activity for a month (p_now: for the tests; the job passes nothing).
-- Returns { scouting, dossiers }: how many of each were deleted.
create or replace function public.run_scouting_purge(p_now timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cut timestamptz := coalesce(p_now, now()) - interval '1 month';
  v_scouting integer;
  v_dossiers integer;
begin
  if not private.scouting_purge_enabled() then return jsonb_build_object('scouting', 0, 'dossiers', 0); end if;
  delete from public.team_scouting s
  where s.updated_at < v_cut
    and not exists (select 1 from public.team_rosters r where r.scouting_id = s.id and r.updated_at >= v_cut)
    and not exists (select 1 from public.scrims c where c.opponent_scouting_id = s.id and c.scheduled_at >= v_cut);
  get diagnostics v_scouting = row_count;
  delete from public.opponent_dossiers d
  where greatest(d.updated_at, coalesce(d.published_at, d.updated_at), coalesce(d.snapshot_at, d.updated_at)) < v_cut;
  get diagnostics v_dossiers = row_count;
  return jsonb_build_object('scouting', v_scouting, 'dossiers', v_dossiers);
end
$$;
revoke all on function public.run_scouting_purge(timestamptz) from public, anon, authenticated;

commit;

-- Scheduled where pg_cron exists (daily, 03:40 UTC; returns at once while off).
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('scouting-purge', '40 3 * * *', 'select public.run_scouting_purge()');
  end if;
end
$cron$;
