-- 05/12/2026 · The season peak of each player, shared with their groups (DECISIONS 05/12, LFT announcement).
--
-- A member's app reads its own season peak in the League client (LCU /lol-ranked/v1/ranked-stats, highestTier and
-- highestDivision of Solo/Duo and Flex) and sends it here; teammates read it for the « Peak » of the LFT announcement.
--  - Only the tier and the division: no LP, no wins, no losses (the client gives none for the peak).
--  - The puuid is never sent: the server takes the member's own verified puuid (group_members.puuid, the one the Riot
--    API gives the app), so a member only ever writes their own peak, and the client's raw puuid never leaves the PC
--    (Cyber M1).
--  - One row per group the caller plays in, per queue; the season is the UTC year (seasonStartMs, January 1 UTC).
--    A row of an older season, or of a puuid that is no longer a member's, is forgotten at the next write.
--  - Cyber S2 (05/12): the app sends the Riot ID of the client account it read; the peak goes only to the groups where
--    the member's riot_id is that one (a riot_id change resets the verified puuid), so another account's peak never
--    lands under the member's puuid. The peak stays self-declared (Cyber S1): the app says « lu dans le client ».
--  - Read-only for clients (revoke all, grant select), readable by the group's members only.

create table if not exists public.group_season_peaks (
  group_id uuid not null references public.groups (id) on delete cascade,
  puuid    text not null check (puuid ~ '^[A-Za-z0-9_-]{20,100}$'),
  season   smallint not null check (season between 2026 and 2100),
  queue    text not null check (queue in ('solo', 'flex')),
  tier     text not null check (tier in ('IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER')),
  division text check (division is null or division in ('I', 'II', 'III', 'IV')),
  read_at  timestamptz not null,
  check ((tier in ('MASTER', 'GRANDMASTER', 'CHALLENGER')) = (division is null)),
  primary key (group_id, puuid, queue)
);

alter table public.group_season_peaks enable row level security;
revoke all on table public.group_season_peaks from public, anon, authenticated;
grant select on table public.group_season_peaks to authenticated;
drop policy if exists group_season_peaks_select on public.group_season_peaks;
create policy group_season_peaks_select on public.group_season_peaks for select to authenticated
  using (private.group_role(group_id) is not null);

-- p_peaks: { "solo": { "tier": "GOLD", "division": "II" } | null, "flex": … | null }. A queue sent as null (no peak in
-- the client this season) removes that queue's row. Answers how many groups got the peak.
create or replace function public.submit_season_peak(p_season integer, p_riot_id text, p_peaks jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_season integer := extract(year from (now() at time zone 'utc'))::integer;
  v_q      text;
  v_e      jsonb;
  v_groups integer;
begin
  if v_uid is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
  if p_riot_id is null or length(p_riot_id) > 100 or btrim(p_riot_id) !~ '^[^#]{1,64}#[^#]{1,16}$' then
    raise exception 'BAD_RIOT_ID' using errcode = '22023';
  end if;
  if p_season is distinct from v_season then
    raise exception 'BAD_SEASON' using errcode = '22023';
  end if;
  if p_peaks is null or jsonb_typeof(p_peaks) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_peaks) k where k not in ('solo', 'flex')) then
    raise exception 'BAD_PEAKS' using errcode = '22023';
  end if;
  foreach v_q in array array['solo', 'flex'] loop
    v_e := p_peaks->v_q;
    if v_e is null or jsonb_typeof(v_e) = 'null' then
      continue;
    end if;
    if jsonb_typeof(v_e) <> 'object'
       or exists (select 1 from jsonb_object_keys(v_e) k where k not in ('tier', 'division'))
       or jsonb_typeof(v_e->'tier') is distinct from 'string'
       or (v_e->>'tier') not in ('IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER')
       or (v_e ? 'division' and jsonb_typeof(v_e->'division') not in ('string', 'null'))
       or ((v_e->>'tier') in ('MASTER', 'GRANDMASTER', 'CHALLENGER')) <> ((v_e->>'division') is null)
       or ((v_e->>'division') is not null and (v_e->>'division') not in ('I', 'II', 'III', 'IV')) then
      raise exception 'BAD_PEAKS' using errcode = '22023';
    end if;
  end loop;

  -- The caller's groups: old seasons and puuids that are no longer a member's are forgotten.
  delete from public.group_season_peaks p
  where p.group_id in (select m.group_id from public.group_members m where m.user_id = v_uid)
    and (
      p.season < v_season
      or not exists (
        select 1 from public.group_members m
        where m.group_id = p.group_id and m.puuid = p.puuid and m.puuid_status = 'verified'
      )
      or exists (
        select 1 from public.group_members m
        where m.group_id = p.group_id and m.user_id = v_uid and m.puuid = p.puuid
          and lower(btrim(coalesce(m.riot_id, ''))) <> lower(btrim(p_riot_id))
      )
    );

  -- A queue sent as null: no peak this season, its row goes.
  delete from public.group_season_peaks p
  using public.group_members m
  where m.user_id = v_uid and m.puuid_status = 'verified' and m.puuid is not null
    and lower(btrim(coalesce(m.riot_id, ''))) = lower(btrim(p_riot_id))
    and p.group_id = m.group_id and p.puuid = m.puuid
    and p.queue in (select k from (values ('solo'), ('flex')) v(k) where jsonb_typeof(coalesce(p_peaks->k, 'null'::jsonb)) = 'null');

  insert into public.group_season_peaks as p (group_id, puuid, season, queue, tier, division, read_at)
  select m.group_id, m.puuid, v_season, q.k, p_peaks->q.k->>'tier', p_peaks->q.k->>'division', now()
  from public.group_members m
  cross join (values ('solo'), ('flex')) q(k)
  where m.user_id = v_uid and m.puuid_status = 'verified' and m.puuid is not null
    and lower(btrim(coalesce(m.riot_id, ''))) = lower(btrim(p_riot_id))
    and m.puuid ~ '^[A-Za-z0-9_-]{20,100}$'
    and jsonb_typeof(coalesce(p_peaks->q.k, 'null'::jsonb)) = 'object'
  on conflict (group_id, puuid, queue) do update
    set season = excluded.season, tier = excluded.tier, division = excluded.division, read_at = excluded.read_at;

  select count(distinct m.group_id) into v_groups
  from public.group_members m
  where m.user_id = v_uid and m.puuid_status = 'verified' and m.puuid is not null
    and lower(btrim(coalesce(m.riot_id, ''))) = lower(btrim(p_riot_id));
  return v_groups;
end;
$$;
revoke all on function public.submit_season_peak(integer, text, jsonb) from public, anon;
grant execute on function public.submit_season_peak(integer, text, jsonb) to authenticated;
