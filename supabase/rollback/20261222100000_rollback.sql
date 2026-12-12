-- Rollback of 20261222100000_staff_linked_accounts.sql (comptes reliés par le staff, 12/12).
-- Drops the links and the refusals (the staff would link the accounts again after a re-apply). Re-runnable.

drop function if exists public.refuse_staff_linked_account(uuid);
drop function if exists public.staff_unlink_account(uuid);
drop function if exists public.staff_link_session_account(uuid, uuid, uuid, uuid, text);
drop function if exists public.staff_link_account(uuid, uuid, uuid, text, text, text, text);

drop trigger if exists group_members_drop_staff_links on public.group_members;
drop trigger if exists group_members_release_staff_links on public.group_members;
drop trigger if exists member_riot_accounts_release_staff_links on public.member_riot_accounts;
drop trigger if exists group_guest_players_release_staff_links on public.group_guest_players;
drop trigger if exists group_guest_players_staff_links_follow_merge on public.group_guest_players;

drop table if exists public.group_staff_linked_accounts;
-- The notification type goes back to the production list of 12/12 (its past notifications are deleted first).
delete from public.notifications where type = 'staff_account_linked';
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in ('review_comment','objective_assigned','scrim_created','scrim_updated','scrim_reminder_24h','scrim_reminder_1h','player_inactive','task_assigned','objective_overdue','wellbeing_alert','mention','review_pending','scrim_low_availability','scrim_availability_missing','dev_plan_period_ending','weekly_load_alert','calendar_event_request','event_declined','event_confirmed','staff_roles_changed','member_staff_roles_changed','dossier_published','event_response_reminder','event_request_accepted','event_request_declined','tournament_week_reminder','tournament_result_question','wellbeing_low_suggestion','wellbeing_event_at_risk','wellbeing_recovery_check','wellbeing_scrim_cancel_planned','wellbeing_sub_needed','wellbeing_event_cleared','wellbeing_scrim_auto_cancelled','review_shared','review_coach_note','group_ownership_received'));
drop function if exists private.staff_link_notify();
drop table if exists public.staff_linked_account_refusals;

drop function if exists private.staff_refusal_applies();
drop function if exists private.staff_links_follow_guest_merge();
drop function if exists private.staff_links_release_on_guest_main();
drop function if exists private.staff_link_limits(uuid, uuid, uuid);
drop function if exists private.staff_link_target_ok(uuid, uuid, uuid);
drop function if exists private.staff_links_drop_on_leave();
drop function if exists private.staff_links_release_on_main();
drop function if exists private.group_staff_linked_accounts_guard();
drop function if exists private.can_link_accounts(uuid, uuid);
