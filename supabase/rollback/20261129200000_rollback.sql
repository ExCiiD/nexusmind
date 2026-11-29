-- Rollback of 20261129200000_tryouts_guests_lineup (tryouts, guest players, starters and subs). Wrapped in one
-- transaction (begin / commit). What is lost: the guest players, the games found with them, every member's lineup, the per-user
-- stats selection, and each trial file's link to its guest and its decision date. Trial files whose status is
-- 'invited' go back to 'trialing'. Trial rights go back to is_group_staff (owner, coach, analyst read and write,
-- the manager sees nothing), the policies of 20261114013800_e10_trials.
-- No semicolon inside a comment.

begin;

drop function if exists public.undo_guest_merge(uuid);
drop function if exists public.confirm_guest_merge(uuid, uuid);

drop function if exists public.record_guest_games(uuid, jsonb);
drop function if exists public.set_member_lineup(uuid, uuid, text);
drop function if exists public.remove_group_guest(uuid);
drop function if exists public.update_group_guest(uuid, jsonb);
drop function if exists public.add_group_guest(uuid, text, text, text, text, text, text, text);

drop table if exists public.team_stats_selection;

-- Trials: back to the e10 policies and statuses.
drop policy if exists "trial_evaluations_read" on public.trial_evaluations;
drop policy if exists "trial_evaluations_insert" on public.trial_evaluations;
drop policy if exists "trial_evaluations_update" on public.trial_evaluations;
drop policy if exists "trial_evaluations_delete" on public.trial_evaluations;
drop policy if exists "trial_evaluations_staff" on public.trial_evaluations;
create policy "trial_evaluations_staff" on public.trial_evaluations for all to authenticated
  using (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.is_group_staff(c.group_id)))
  with check (exists (select 1 from public.trial_candidates c where c.id = trial_evaluations.candidate_id and private.is_group_staff(c.group_id)));

drop policy if exists "trial_candidates_read" on public.trial_candidates;
drop policy if exists "trial_candidates_insert" on public.trial_candidates;
drop policy if exists "trial_candidates_update" on public.trial_candidates;
drop policy if exists "trial_candidates_delete" on public.trial_candidates;
drop policy if exists "trial_candidates_staff" on public.trial_candidates;
create policy "trial_candidates_staff" on public.trial_candidates for all to authenticated
  using (private.is_group_staff(group_id)) with check (private.is_group_staff(group_id));

drop trigger if exists trial_candidates_decided_at on public.trial_candidates;
drop function if exists private.trial_candidates_decided_at();
drop index if exists public.trial_candidates_guest_uniq;
alter table public.trial_candidates drop constraint if exists trial_candidates_guest_fk;
alter table public.trial_candidates drop column if exists guest_id;
alter table public.trial_candidates drop column if exists decided_at;
update public.trial_candidates set status = 'trialing' where status = 'invited';
alter table public.trial_candidates drop constraint if exists trial_candidates_status_check;
alter table public.trial_candidates add constraint trial_candidates_status_check
  check (status in ('trialing', 'kept', 'rejected'));

drop table if exists public.group_guest_games;

drop trigger if exists group_members_propose_guest_merge on public.group_members;
drop function if exists private.group_members_propose_guest_merge();
drop trigger if exists group_members_merge_guest on public.group_members;
drop function if exists private.group_members_merge_guest();
alter table public.group_members drop constraint if exists group_members_lineup_check;
alter table public.group_members drop column if exists lineup;

drop table if exists public.group_guest_players;

drop function if exists private.can_read_trials(uuid, uuid);
drop function if exists private.can_manage_roster(uuid, uuid);

commit;
