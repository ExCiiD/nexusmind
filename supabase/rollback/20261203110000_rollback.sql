-- Rollback of 20261203110000_custom_objective.sql. Re-runnable.
-- Written objectives are lost (their rows are dropped: objective_ids '{custom}' means nothing without the label).
-- anon's grants are not given back on purpose (no policy ever gave it a row).
begin;

delete from public.assigned_objectives where custom_label is not null;
alter table public.assigned_objectives drop constraint if exists assigned_objectives_custom_label_check;
alter table public.assigned_objectives drop column if exists custom_label;

grant update on public.assigned_objectives to authenticated;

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
    jsonb_build_object('groupId', new.group_id, 'objectiveIds', new.objective_ids,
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
      jsonb_build_object('groupId', r.group_id, 'objectiveIds', r.objective_ids, 'dueDate', r.due_date),
      '/session');
    update public.assigned_objectives set overdue_notified = true where id = r.id;
  end loop;
end;
$$;

commit;
