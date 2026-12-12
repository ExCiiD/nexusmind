-- A closed trial takes the tryout role away (DECISIONS 12/12 « Un seul roster partout », docs/notes/roster-coherent.md).
-- NOT APPLIED: Cyber review, then the user's go relayed by the Chief.
-- Rollback: supabase/rollback/20261221100000_rollback.sql.
--
-- Before: 20261130120000 gave tryout when a trial opened and never took it away ("the staff sets the roles after a
-- decision"). In practice the staff did not: Gridouu (AscendTest) kept tryout after his trial was rejected and showed
-- as a trial player on some screens and not on others.
--
-- Now, when a trial file becomes kept or rejected and the person has no other open trial file in the group:
--   * rejected: tryout is removed. A guest may be left with no role (no longer a player, the guest row and the trial
--     file are kept). A member keeps tryout only when it is their only role (group_members needs one role at least);
--     the client already ignores a tryout role whose trial files are all closed (rosterCore rule 5).
--   * kept: tryout becomes sub when the person holds neither starter nor sub (they join the roster as a sub, the
--     staff promotes them to starter by hand). User's decision 12/12 (DECISIONS « Essai gardé = sub »): whoever
--     decides it on the staff, the assistant coach included (can_manage_trials): the trigger runs as its owner.
--     When the group has no sub place left (group_caps_guard, GROUP_FULL), the roles do not change (tryout stays, the
--     staff makes room): the trial's status is saved all the same.
-- Deleting a trial file changes no role (unchanged).
-- Re-runnable. No semicolon inside a comment.

create or replace function private.trial_candidates_drop_tryout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open boolean;
begin
  if new.status not in ('kept', 'rejected') or old.status is not distinct from new.status then
    return null;
  end if;
  -- Another open trial file of the same person in the group keeps the role.
  select exists (
    select 1 from public.trial_candidates c
    where c.group_id = new.group_id and c.id <> new.id and c.status in ('invited', 'trialing')
      and ((new.guest_id is not null and c.guest_id = new.guest_id) or (new.user_id is not null and c.user_id = new.user_id))
  ) into v_open;
  if v_open then
    return null;
  end if;

  begin
  if new.guest_id is not null then
    update public.group_guest_players
    set roles = private.roster_roles_canonical(
      case when new.status = 'kept' and not (roles && array['starter', 'sub'])
        then array_remove(roles, 'tryout') || array['sub']
        else array_remove(roles, 'tryout') end)
    where id = new.guest_id and group_id = new.group_id and merged_user_id is null and 'tryout' = any(roles);
  end if;

  if new.user_id is not null then
    update public.group_members
    set roles = private.roster_roles_canonical(
      case when new.status = 'kept' and not (roles && array['starter', 'sub'])
        then array_remove(roles, 'tryout') || array['sub']
        else array_remove(roles, 'tryout') end)
    where group_id = new.group_id and user_id = new.user_id and 'tryout' = any(roles)
      -- group_members needs one role at least: a rejected member whose only role is tryout keeps it.
      and (new.status = 'kept' or cardinality(roles) > 1);
  end if;
  exception when sqlstate 'P0001' then
    -- GROUP_FULL: no sub place left; the roles stay as they are, the status change goes through.
    if sqlerrm <> 'GROUP_FULL' then raise; end if;
  end;
  return null;
end;
$$;
revoke all on function private.trial_candidates_drop_tryout() from public, anon, authenticated;

drop trigger if exists trial_candidates_drop_tryout on public.trial_candidates;
create trigger trial_candidates_drop_tryout
  after update of status on public.trial_candidates
  for each row execute function private.trial_candidates_drop_tryout();

-- Existing data: guests still marked tryout whose trial files are all closed (12/12: none left after the AscendTest
-- fix, kept for other databases). Members are left alone (one role at least, the client ignores it).
update public.group_guest_players gp
set roles = array_remove(gp.roles, 'tryout')
where 'tryout' = any(gp.roles) and gp.merged_user_id is null
  and exists (select 1 from public.trial_candidates c where c.guest_id = gp.id)
  and not exists (select 1 from public.trial_candidates c where c.guest_id = gp.id and c.status in ('invited', 'trialing'));
