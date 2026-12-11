-- 12/12/2026 (Drafter Ascend, lot 4 serveur: what the room shows about the event and the team). WRITTEN, NOT APPLIED.
-- Rollback: supabase/rollback/20261212110300_rollback.sql. Tests: scripts/test-draft-series.mjs. Additive: one function.
--
-- public.draft_series_context(series): for a confirmed member of the group of team A (the holder, called by the app or by
-- the worker with the holder's own JWT when the room opens), returns
--   event    the series' calendar event: kind, title, startsAt (null when the event was deleted)
--   teamA    the players of team A with their lane: display name, lane (TOP, JUNGLE, MID, ADC, SUPPORT) and status
--            (starter or substitute). Read from team_rosters, WITHOUT riot id, tag line, region or puuid.
-- Nothing about the opponent: the draft server never keeps an opponent roster (spec 1.2). The holder's browser reads
-- it from the event under its own session, as the strategy help is read (spec 4.1).
-- Every definer function pins search_path = ''. Re-runnable.

create or replace function public.draft_series_context(p_series text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_series public.draft_series;
begin
  if v_uid is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into v_series from public.draft_series where id = p_series;
  -- One answer for an unknown series and for someone who is not a confirmed member of team A's group.
  if v_series.id is null or not private.is_confirmed_group_member(v_series.team_a_group_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'event', (select jsonb_build_object('kind', e.kind, 'title', e.title, 'startsAt', e.starts_at)
                from public.calendar_events e where e.id = v_series.event_id),
    'teamA', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', r.display_name,
               'lane', r.role,
               'status', case r.status when 'starter' then 'starter' else 'substitute' end)
             order by case r.status when 'starter' then 0 else 1 end,
                      case r.role when 'TOP' then 0 when 'JUNGLE' then 1 when 'MID' then 2 when 'ADC' then 3 else 4 end,
                      r.display_name)
        from public.team_rosters r
       where r.group_id = v_series.team_a_group_id and r.status in ('starter', 'substitute')), '[]'::jsonb));
end;
$$;
revoke all on function public.draft_series_context(text) from public, anon;
grant execute on function public.draft_series_context(text) to authenticated;
