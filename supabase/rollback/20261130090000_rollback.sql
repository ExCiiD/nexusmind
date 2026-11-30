-- Rollback of 20261130090000_access_requests.sql: removes the purge job, the functions, the token table and the
-- requests table. Deletes every stored access request. Export them first from the dashboard if they are still needed.
-- Put the mailto back on the site (site/src/pages/shell.mjs) in the same deploy, and remove the Worker route.
-- Re-runnable.

select cron.unschedule('access-requests-purge') where exists (select 1 from cron.job where jobname = 'access-requests-purge');
drop function if exists private.purge_access_requests();
drop function if exists public.submit_access_request(text, text, text, text, text, text, text, text, text);
drop table if exists public.access_requests;
drop table if exists private.access_form_secret;
drop function if exists private.access_requests_guard();
