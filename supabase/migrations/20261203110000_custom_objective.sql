-- Objectif personnalisé à assigner (DECISIONS 03/12): the coach WRITES the objective of a player, the prefilled list
-- (the existing objectives) only fills the field. WRITTEN, NOT APPLIED: Cyber review, then the user's go. Re-runnable.
-- Rollback: supabase/rollback/20261203110000_rollback.sql.
--
-- public.assigned_objectives keeps its shape (objective_ids text[] of 1 to 3 ids), plus:
--   custom_label text: the written objective, 3 to 120 characters once trimmed. When it is set, objective_ids is
--   exactly '{custom}' (so every older reader still finds one id and the cardinality check holds), and 'custom' never
--   appears without it. An objective picked from the list keeps custom_label null, as today.
--
-- Grants: until now authenticated could UPDATE every column, and the RLS lets a player update their own row (to tick
-- it done). A player could thus rewrite the objective the coach gave them, the new label included. The app only ever
-- updates `status` (collabCore.setAssignmentStatus): UPDATE is narrowed to that column. anon loses everything (no
-- policy gives it a row, this only removes a needless grant).
--
-- Notifications: objective_assigned and objective_overdue carry customLabel next to objectiveIds, so a written
-- objective can be named in the notification.

alter table public.assigned_objectives add column if not exists custom_label text;

alter table public.assigned_objectives drop constraint if exists assigned_objectives_custom_label_check;
alter table public.assigned_objectives add constraint assigned_objectives_custom_label_check check (
  (custom_label is null and not ('custom' = any (objective_ids)))
  or (custom_label is not null and length(btrim(custom_label)) between 3 and 120 and objective_ids = array['custom']::text[])
);

revoke all on public.assigned_objectives from anon;
revoke update on public.assigned_objectives from authenticated;
grant update (status) on public.assigned_objectives to authenticated;

create or replace function public.notify_objective_assigned()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare assigner_name text;
begin
  if new.assigned_by = new.player_id then return new; end if;
  select display_name into assigner_name from public.group_members
    where group_id = new.group_id and user_id = new.assigned_by;
  perform private.notify(new.player_id, 'objective_assigned',
    jsonb_build_object('groupId', new.group_id, 'objectiveIds', new.objective_ids, 'customLabel', new.custom_label,
                        'assignedByName', coalesce(assigner_name, '?')),
    '/session');
  return new;
end;
$$;

create or replace function public.run_objective_overdue_check()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r public.assigned_objectives;
begin
  for r in
    select * from public.assigned_objectives
    where status = 'open' and not overdue_notified and due_date is not null and due_date < current_date
  loop
    perform private.notify(r.player_id, 'objective_overdue',
      jsonb_build_object('groupId', r.group_id, 'objectiveIds', r.objective_ids, 'customLabel', r.custom_label,
                         'dueDate', r.due_date),
      '/session');
    update public.assigned_objectives set overdue_notified = true where id = r.id;
  end loop;
end;
$$;
