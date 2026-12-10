-- Rollback of 20261205235000_team_review_dismissals.sql: removes the « À revoir » removals and their calibration journal.
-- Every removed moment shows again in Sessions d'équipe › À revoir. The journal's rows are LOST: export them first
-- (scripts/review-dismissals-report.ts --dump, or `select * from public.team_review_dismissals`) if Engine still needs
-- them. Re-runnable, one transaction.
begin;

drop function if exists public.team_review_dismissed_keys(uuid);
drop function if exists public.restore_team_review_moment(uuid);
drop function if exists public.undo_team_review_dismissal(uuid);
drop function if exists public.dismiss_team_review_moment(uuid, text, text, text, text, text, int, text, text);
drop table if exists public.team_review_dismissals;

commit;
