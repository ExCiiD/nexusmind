-- 05/12/2026 — the server accepts team game summaries of the objective rules version 7.
-- apply AFTER 20261203150000_team_summary_minimap_writer.sql (it defines private.max_objective_rules_version()).
--
-- Why: OBJECTIVE_RULES_SPEC.version goes from 6 to 7 (src/lib/microReview/objectiveRules.ts: the prio reads the corner of
-- the side lanes, docs/moteur/RAPPORT_REVUE_MOTEUR_05-12.md § 7.2). set_team_game_timeline_summary refuses a summary whose
-- players.objectiveRules.v is above private.max_objective_rules_version(): without this migration every summary written
-- by the new engine is refused (the RPC returns false, the apps keep their own reading, nothing is lost).
--
-- What it changes: the constant only, 6 -> 7. Nothing else of 20261203150000 is touched (who may write, the minimap rule,
-- the size limit). Version 6 summaries stay accepted, so apps not yet updated keep writing.
-- Order: apply this BEFORE shipping the build whose engine is version 7.
-- tests/unit/summaryWriterMigration.test.ts fails when this constant and OBJECTIVE_RULES_SPEC.version differ.
-- Not applied anywhere yet: the user's go. Rollback: supabase/rollback/20261205190000_rollback.sql.

create or replace function private.max_objective_rules_version()
returns int
language sql
immutable
set search_path = ''
as $$ select 7 $$;
revoke all on function private.max_objective_rules_version() from public, anon, authenticated;
