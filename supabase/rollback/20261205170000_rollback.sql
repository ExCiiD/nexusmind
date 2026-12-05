-- Rollback of 20261205170000_task_requests.sql. The review and POV requests stay as ordinary tasks.
drop trigger if exists game_vod_links_close_pov on public.game_vod_links;
drop function if exists private.close_pov_requests();
drop table if exists public.game_vod_links;
drop function if exists public.request_review(uuid, text, text, text);
drop function if exists public.mark_task_opened(uuid);
drop trigger if exists tasks_guard_marks on public.tasks;
drop function if exists private.tasks_guard_marks();
drop index if exists public.tasks_unopened_idx;
alter table public.tasks drop column if exists discord_reminded_at;
alter table public.tasks drop column if exists opened_at;
alter table public.tasks drop column if exists payload;
alter table public.tasks drop column if exists kind;
