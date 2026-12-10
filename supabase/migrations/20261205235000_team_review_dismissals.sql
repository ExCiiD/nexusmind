-- 05/12 (DECISIONS « À revoir : supprimer un faux moment, avec sa raison ») : in Sessions d'équipe › À revoir, a player
-- or the staff can remove a moment the engine detected by mistake (a death, a lost fight, a fight without conversion, a
-- lost objective setup), saying why if they want. The moment disappears for the whole group, and every removal is kept
-- in a calibration journal that Engine reads later (scripts/review-dismissals-report.ts → docs/moteur/
-- RAPPORT_SUPPRESSIONS_A_REVOIR.md). Removals without a reason count too.
--
-- Who may remove a moment (checked here, mirrored by src/pages/TeamSessions/sessions/dismissals.ts canDismissMoment):
--   - the STAFF of the game's group (private.is_group_staff: owner, coach — head or assistant —, analyst): any moment;
--   - a PLAYER of the game (private.played_team_game: a member whose server-verified puuid is a participant of the
--     game's match, trial players included): the team's moments of that game and their OWN deaths, never another
--     player's death nor a guest's.
-- Who reads what:
--   - every member of the group: which moments are removed (game id + moment key, and whether the removal is theirs),
--     through public.team_review_dismissed_keys only — never who removed it nor why;
--   - the staff: the whole journal of their group (table select, RLS);
--   - the author: their own rows (to undo).
-- Writes go through the three security-definer RPCs only (no insert / update / delete policy, privileges revoked):
--   - public.dismiss_team_review_moment: the server fills the group, session, match id, author, role and date from the
--     game and auth.uid(); the client gives the moment's key, kind, rule (+ tag, version), timer, subject and reason,
--     each bounded and checked against the game (the key must name that game, its kind and its subject);
--   - public.undo_team_review_dismissal: the author removes their own row within 15 minutes (« Annuler » after the
--     removal). Nothing else deletes a row: the journal is the calibration data;
--   - public.restore_team_review_moment (Cyber D2, 05/12): the staff puts a removed moment back for the group. The row
--     stays, marked restored_by / restored_at (a removal the staff overturned is calibration data too); the moment can
--     then be removed again (a new row).
-- Cost (Cyber D1, 05/12): the key's objective kind is the engine's closed list, and an author may remove at most
-- 100 moments per game and 300 per 24 hours (TOO_MANY), staff included.
-- The journal outlives a deleted team session (session_id / game_id set to null, match_id kept); it goes with its group.
--
-- ORDER: needs 20261203150000_team_summary_minimap_writer (private.played_team_game) and 20261204150000_planning_staff_roles
-- (private.coach_level_of), both applied in production.
-- Not applied anywhere yet: Cyber review, PGlite test by Back, then the user's go.
-- Rollback: supabase/rollback/20261205235000_rollback.sql.

create table if not exists public.team_review_dismissals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  session_id uuid references public.team_sessions (id) on delete set null,
  game_id uuid references public.team_session_games (id) on delete set null,
  match_id text not null check (char_length(match_id) between 1 and 64),
  moment_key text not null check (char_length(moment_key) between 3 and 200),
  moment_kind text not null check (moment_kind in ('isolated', 'early', 'teamfight', 'skirmish', 'fight', 'objective')),
  rule text not null check (rule ~ '^[a-z][A-Za-z0-9_.-]{0,63}$'),
  rule_tag text check (rule_tag is null or rule_tag ~ '^[A-Za-z0-9_.:-]{1,64}$'),
  rule_version text check (rule_version is null or rule_version ~ '^[A-Za-z0-9_.:/-]{1,64}$'),
  at_sec int not null check (at_sec between 0 and 14400),
  subject_user uuid references auth.users (id) on delete set null,
  subject_guest text check (subject_guest is null or subject_guest ~ '^guest:[A-Za-z0-9_-]{1,64}$'),
  dismissed_by uuid references auth.users (id) on delete set null,
  dismissed_role text not null check (dismissed_role in ('owner', 'coach', 'assistant_coach', 'analyst', 'player')),
  reason text check (reason is null or char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  -- Cyber D2: the staff overturned the removal (the moment shows again; the row stays for calibration).
  restored_by uuid references auth.users (id) on delete set null,
  restored_at timestamptz
);

-- One standing removal per moment of a game (a second click, another PC: the first one stands); a restored one no
-- longer counts, so the moment can be removed again.
create unique index if not exists team_review_dismissals_moment_uq
  on public.team_review_dismissals (game_id, moment_key) where game_id is not null and restored_at is null;
create index if not exists team_review_dismissals_group_idx on public.team_review_dismissals (group_id, created_at desc);
create index if not exists team_review_dismissals_by_idx on public.team_review_dismissals (dismissed_by, created_at desc);

alter table public.team_review_dismissals enable row level security;

revoke all on table public.team_review_dismissals from public, anon, authenticated;
grant select on table public.team_review_dismissals to authenticated;

drop policy if exists team_review_dismissals_read on public.team_review_dismissals;
create policy team_review_dismissals_read on public.team_review_dismissals
  for select to authenticated
  using (
    dismissed_by = (select auth.uid())
    or private.is_group_staff(group_id, (select auth.uid()))
  );

-- ── Remove a moment ──────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.dismiss_team_review_moment(
  p_game uuid,
  p_moment_key text,
  p_kind text,
  p_rule text,
  p_rule_tag text,
  p_rule_version text,
  p_at_sec int,
  p_subject text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_game public.team_session_games;
  v_group uuid;
  v_staff boolean;
  v_role text;
  v_prefix text;
  v_rest text;
  v_subject_user uuid;
  v_subject_guest text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_game from public.team_session_games where id = p_game;
  if v_game.id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  v_group := private.team_session_group(v_game.session_id);
  -- A non-member learns nothing about the game (same answer as a missing one).
  if v_group is null or private.group_role(v_group) is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  -- The moment: kind, subject, and a key that names this game.
  if p_kind is null or p_kind not in ('isolated', 'early', 'teamfight', 'skirmish', 'fight', 'objective') then
    raise exception 'INVALID_MOMENT' using errcode = '22023';
  end if;
  if p_moment_key is null or char_length(p_moment_key) > 200 or p_at_sec is null or p_at_sec < 0 or p_at_sec > 14400 then
    raise exception 'INVALID_MOMENT' using errcode = '22023';
  end if;
  -- The timer falls inside the game (match-v5 gameDuration, in seconds), when the match is stored.
  if jsonb_typeof(v_game.match_json -> 'info' -> 'gameDuration') = 'number'
     and p_at_sec > (v_game.match_json -> 'info' ->> 'gameDuration')::numeric + 5 then
    raise exception 'INVALID_MOMENT' using errcode = '22023';
  end if;
  if p_kind in ('isolated', 'early') then
    -- A death: its player is the subject (a member's user id, or guest:<id> for a trial without an account).
    if p_subject is null then
      raise exception 'INVALID_MOMENT' using errcode = '22023';
    end if;
    if p_subject ~ '^guest:[A-Za-z0-9_-]{1,64}$' then
      v_subject_guest := p_subject;
    elsif p_subject ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      v_subject_user := p_subject::uuid;
    else
      raise exception 'INVALID_MOMENT' using errcode = '22023';
    end if;
    v_prefix := 'd:' || p_subject || ':' || p_game::text || ':';
  else
    -- A team moment: no subject.
    if p_subject is not null then
      raise exception 'INVALID_MOMENT' using errcode = '22023';
    end if;
    v_prefix := case p_kind
      when 'fight' then 'f:'
      when 'objective' then 'o:'
      else 'l:'
    end || p_game::text || ':';
  end if;
  if not starts_with(p_moment_key, v_prefix) then
    raise exception 'INVALID_MOMENT' using errcode = '22023';
  end if;
  v_rest := substr(p_moment_key, char_length(v_prefix) + 1);
  -- The rest of the key: the timer (« 754 », « 754.5 »), after the objective's kind for an objective (« dragon:754 »).
  if p_kind = 'objective' then
    -- Cyber D1: the engine's objective kinds only (SetupKind, src/lib/teamCollectiveStatsCore.ts).
    if v_rest !~ '^(dragon|elder|grubs|herald|baron):[0-9]{1,5}(\.[0-9]{1,3})?$' then
      raise exception 'INVALID_MOMENT' using errcode = '22023';
    end if;
  elsif v_rest !~ '^[0-9]{1,5}(\.[0-9]{1,3})?$' then
    raise exception 'INVALID_MOMENT' using errcode = '22023';
  end if;
  if p_rule is null or p_rule !~ '^[a-z][A-Za-z0-9_.-]{0,63}$'
     or (p_rule_tag is not null and p_rule_tag !~ '^[A-Za-z0-9_.:-]{1,64}$')
     or (p_rule_version is not null and p_rule_version !~ '^[A-Za-z0-9_.:/-]{1,64}$') then
    raise exception 'INVALID_MOMENT' using errcode = '22023';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'REASON_TOO_LONG' using errcode = '22001';
  end if;

  -- Who: the staff for any moment; a player of the game for the team's moments and their own deaths.
  v_staff := private.is_group_staff(v_group, v_uid);
  if not v_staff then
    if not private.played_team_game(p_game, v_uid) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
    if p_kind in ('isolated', 'early') and (v_subject_user is null or v_subject_user <> v_uid) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  end if;
  v_role := case
    when private.has_group_role(v_group, array['owner'], v_uid) then 'owner'
    when private.coach_level_of(v_group, v_uid) = 'assistant' then 'assistant_coach'
    when private.has_group_role(v_group, array['coach'], v_uid) then 'coach'
    when private.has_group_role(v_group, array['analyst'], v_uid) then 'analyst'
    else 'player'
  end;

  -- Already removed (another click, another member): the first removal stands, and it costs nothing.
  select id into v_id from public.team_review_dismissals
  where game_id = p_game and moment_key = p_moment_key and restored_at is null;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'status', 'already');
  end if;
  -- Cyber D1: at most 100 removals per game and 300 per 24 hours by the same author (restored ones count).
  if (select count(*) from public.team_review_dismissals where dismissed_by = v_uid and game_id = p_game) >= 100
     or (select count(*) from public.team_review_dismissals where dismissed_by = v_uid and created_at > now() - interval '24 hours') >= 300 then
    raise exception 'TOO_MANY' using errcode = '54000';
  end if;

  insert into public.team_review_dismissals (
    group_id, session_id, game_id, match_id, moment_key, moment_kind, rule, rule_tag, rule_version, at_sec,
    subject_user, subject_guest, dismissed_by, dismissed_role, reason
  ) values (
    v_group, v_game.session_id, v_game.id, v_game.match_id, p_moment_key, p_kind, p_rule, p_rule_tag, p_rule_version, p_at_sec,
    v_subject_user, v_subject_guest, v_uid, v_role, v_reason
  )
  on conflict (game_id, moment_key) where game_id is not null and restored_at is null do nothing
  returning id into v_id;

  if v_id is null then
    -- Already removed (another click, another member): the first removal stands.
    select id into v_id from public.team_review_dismissals
    where game_id = p_game and moment_key = p_moment_key and restored_at is null;
    return jsonb_build_object('id', v_id, 'status', 'already');
  end if;
  return jsonb_build_object('id', v_id, 'status', 'dismissed');
end;
$$;
revoke all on function public.dismiss_team_review_moment(uuid, text, text, text, text, text, int, text, text) from public, anon;
grant execute on function public.dismiss_team_review_moment(uuid, text, text, text, text, text, int, text, text) to authenticated;

-- ── Undo (« Annuler », right after) ──────────────────────────────────────────────────────────────────────────────────

create or replace function public.undo_team_review_dismissal(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_done uuid;
begin
  if v_uid is null then
    return false;
  end if;
  delete from public.team_review_dismissals
  where id = p_id and dismissed_by = v_uid and restored_at is null and created_at > now() - interval '15 minutes'
  returning id into v_done;
  return v_done is not null;
end;
$$;
revoke all on function public.undo_team_review_dismissal(uuid) from public, anon;
grant execute on function public.undo_team_review_dismissal(uuid) to authenticated;

-- ── Restore (Cyber D2): the staff puts a removed moment back for the whole group ──────────────────────────────────────

create or replace function public.restore_team_review_moment(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_done uuid;
begin
  if v_uid is null then
    return false;
  end if;
  update public.team_review_dismissals d
  set restored_by = v_uid, restored_at = now()
  where d.id = p_id and d.restored_at is null and private.is_group_staff(d.group_id, v_uid)
  returning d.id into v_done;
  return v_done is not null;
end;
$$;
revoke all on function public.restore_team_review_moment(uuid) from public, anon;
grant execute on function public.restore_team_review_moment(uuid) to authenticated;

-- ── What every member reads: the removed moments of their group (no author, no reason) ───────────────────────────────

create or replace function public.team_review_dismissed_keys(p_group uuid)
returns table (id uuid, game_id uuid, moment_key text, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.game_id, d.moment_key, d.dismissed_by = (select auth.uid())
  from public.team_review_dismissals d
  where d.group_id = p_group
    and d.game_id is not null
    and d.restored_at is null
    and private.group_role(p_group) is not null
$$;
revoke all on function public.team_review_dismissed_keys(uuid) from public, anon;
grant execute on function public.team_review_dismissed_keys(uuid) to authenticated;
