-- Rollback of 20261221100000_trial_close_drops_tryout.sql: closing a trial no longer changes the roles.
-- The roles already changed by the trigger are not put back (they were the intended result).
begin;
drop trigger if exists trial_candidates_drop_tryout on public.trial_candidates;
drop function if exists private.trial_candidates_drop_tryout();
commit;
