-- Confidentialité des tournois (DECISIONS 06/12/2026, privacy policy 0.5 § 7): opposing rosters are deleted 6 months
-- after the tournament ends. Re-runnable. Written, NOT applied: Cyber review, PGlite test
-- (scripts/test-tournament-roster-purge.mjs), then the user's go.
--
-- What goes, for every team of a tournament (tournament_teams are the other teams; ours is the group itself):
--   - players (Riot IDs and roles) → [];
--   - opgg_url when it holds more than a site's address (a summoner, multisearch or profile link names players).
-- What stays: the team's name, pool, seed, the matches and results (the group's history; not personal data).
-- When: 6 months after the end, the end being the day the tournament was marked finished (finished_at, Paris time),
-- else its last day (ends_on). A tournament still planned or ongoing past ends_on counts from ends_on. Cyber RP1: a
-- tournament reopened (status leaves 'finished') loses its finished_at, so a replay counts from its real end.
--
-- Daily pg_cron job, OFF until private.tournament_roster_purge_enabled() answers true: the next migration
-- (20261206020000_tournament_roster_purge_on.sql) turns it on, applied together with this one (the privacy policy 0.5
-- promises the purge). The job returns at once while it is off.
begin;

-- Cyber RP2: stable, not immutable (a planned call never keeps the old answer once it is replaced).
create or replace function private.tournament_roster_purge_enabled()
returns boolean language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.tournament_roster_purge_enabled() from public, anon, authenticated;

-- The day a tournament's opposing rosters may be deleted.
create or replace function private.tournament_roster_purge_on(p_ends_on date, p_finished_at timestamptz)
returns date language sql immutable set search_path = ''
as $$ select (coalesce((p_finished_at at time zone 'Europe/Paris')::date, p_ends_on) + interval '6 months')::date $$;
revoke all on function private.tournament_roster_purge_on(date, timestamptz) from public, anon, authenticated;

-- Whether an OP.GG-like address names players (anything past the site's address, a path or a query).
create or replace function private.opgg_url_names_players(p_url text)
returns boolean language sql immutable set search_path = ''
as $$ select p_url is not null and p_url !~ '^https://[^/?#]+/?$' $$;
revoke all on function private.opgg_url_names_players(text) from public, anon, authenticated;

-- Deletes the rosters due (p_today: for the tests; the job passes nothing). Returns the number of teams cleared.
create or replace function public.run_tournament_roster_purge(p_today date default null)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_today date := coalesce(p_today, (now() at time zone 'Europe/Paris')::date);
  v_cleared integer;
begin
  if not private.tournament_roster_purge_enabled() then return 0; end if;
  update public.tournament_teams tt
  set players = '[]'::jsonb,
      opgg_url = case when private.opgg_url_names_players(tt.opgg_url) then null else tt.opgg_url end
  from public.tournaments t
  where t.id = tt.tournament_id and t.group_id = tt.group_id
    and private.tournament_roster_purge_on(t.ends_on, t.finished_at) <= v_today
    and (jsonb_array_length(tt.players) > 0 or private.opgg_url_names_players(tt.opgg_url));
  get diagnostics v_cleared = row_count;
  return v_cleared;
end
$$;
revoke all on function public.run_tournament_roster_purge(date) from public, anon, authenticated;

-- Cyber RP1: reopened (status leaves 'finished'), the tournament has not ended: its finished_at goes; the next
-- finish_tournament sets it again (coalesce(finished_at, now())).
create or replace function private.tournament_reopen_clears_finished_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.status = 'finished' and new.status <> 'finished' then new.finished_at := null; end if;
  return new;
end
$$;
revoke all on function private.tournament_reopen_clears_finished_at() from public, anon, authenticated;
drop trigger if exists tournaments_reopen_clears_finished_at on public.tournaments;
create trigger tournaments_reopen_clears_finished_at
  before update of status on public.tournaments
  for each row execute function private.tournament_reopen_clears_finished_at();

commit;

-- Scheduled where pg_cron exists (daily, 03:20 UTC; returns at once while off).
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('tournament-roster-purge', '20 3 * * *', 'select public.run_tournament_roster_purge()');
  end if;
end
$cron$;
