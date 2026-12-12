-- Rollback of 20261220100000_team_eval_grid_player_evals.sql (team-play grid and player evaluations, 12/12).
-- Drops the group grids and every player evaluation. trial_evaluations is untouched by the migration.
begin;
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['player_eval_scores', 'player_eval_rounds', 'team_eval_criteria', 'team_eval_families'] loop
      if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime drop table public.%I', t);
      end if;
    end loop;
  end if;
end
$$;
drop table if exists public.player_eval_scores;
drop table if exists public.player_eval_rounds;
drop table if exists public.team_eval_criteria;
drop table if exists public.team_eval_families;
drop function if exists public.my_team_evaluations(uuid);
drop function if exists private.can_edit_team_grid(uuid, uuid);
drop function if exists private.can_write_eval_round(uuid, uuid);
drop function if exists private.can_read_eval_round(uuid, uuid);
drop function if exists private.player_eval_scores_guard();
drop function if exists private.player_eval_rounds_guard();
drop function if exists private.team_eval_grid_guard();
drop function if exists private.is_eval_lane_labels(jsonb);
commit;
