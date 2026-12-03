-- Rollback of 20261203100000_team_followup.sql (Coaching › Suivi équipe, Lot 19). Re-runnable.
-- Drops every follow-up row (points, notes, KPIs, weekly entries, resources, agendas): take a dump first if the
-- feature was used. The apps then get « table not found » and show the empty Suivi équipe.
begin;

drop function if exists public.save_team_followup_agenda(uuid, boolean, jsonb);
drop function if exists public.team_followup_weekly_summary(uuid, date);

drop table if exists public.team_followup_resource_views;
drop table if exists public.team_followup_agenda_reads;
drop table if exists public.team_followup_agenda_items;
drop table if exists public.team_followup_agendas;
drop table if exists public.team_followup_resources;
drop table if exists public.team_followup_weekly_player;
drop table if exists public.team_followup_weekly_coach;
drop table if exists public.team_followup_kpis;
drop table if exists public.team_followup_notes;
drop table if exists public.team_followup_point_news;
drop table if exists public.team_followup_points;

drop function if exists private.team_followup_cap();
drop function if exists private.team_followup_news();
drop function if exists private.team_followup_set_group();
drop function if exists private.team_followup_weekly_coach_touch();
drop function if exists private.plays_in_group(uuid, uuid);
drop function if exists private.can_manage_followup(uuid, uuid);
drop function if exists private.can_view_followup(uuid, uuid);

commit;
