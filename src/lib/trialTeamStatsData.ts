/**
 * Loading of a trial file's team stats (trialTeamStatsCore.ts), shared by the desktop and the web, which only give
 * their match bodies: the desktop reads MatchCache only (no Riot call), the web its tab LRU then the proxy's R2 store.
 *
 * Rights: the trial file is read under RLS (owner, coach, manager, analyst), so a player gets NOT_FOUND.
 * The window: the trial period when set (start day to end day included, or to now), else the current season.
 * The trial player's team games:
 *  - a guest: the games found with the team (group_guest_games: flex 440 and custom games 0);
 *  - a member: their flex team games (lobbyFormData, 3 players of the group or more on one side, cached 5 min);
 *  - both (a merged guest): the union;
 *  - and the group's scrim and tournament rows (team_custom_games) they are in.
 * The reference and the scatter: the group's published roster (team_rosters, starters and subs with their role), each
 * player's flex team games from the same Lobby form, and the same scrim / tournament rows.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { fail } from './supabaseErrors'
import { listGroupCustomGames, fromGroupRow } from './teamCustomGamesCore'
import { getSharedTeam } from './teamCore'
import { loadLobbyForm, type LobbyFormDeps } from './lobbyFormData'
import { seasonStartMs } from './lobbyFormCore'
import { trialTeamStats, type TeamRosterRef, type TrialRoleKey, type TrialTeamStats } from './trialTeamStatsCore'
import { refKey, type ComparePlayerRef, type TrialCompareResult } from './trialCompare'
import { listGroupStaffLinks, staffLinkedPuuidsOf, type StaffLinkedAccount, type StaffLinkTarget } from './staffLinkedAccountsCore'
import type { StatsIdentity } from './trialTeamStatsCore'

/** 12/12 (comptes reliés par le staff): the verified accounts linked to a guest and / or a member, as identities. */
export function linkedIdentities(links: readonly StaffLinkedAccount[], targets: StaffLinkTarget[], displayName: string, exclude: string | null): StatsIdentity[] {
  const seen = new Set<string>(exclude ? [exclude] : [])
  const out: StatsIdentity[] = []
  for (const t of targets) for (const a of staffLinkedPuuidsOf(links, t)) {
    if (seen.has(a.puuid)) continue
    seen.add(a.puuid)
    const l = links.find((x) => x.puuid === a.puuid)
    out.push({ puuid: a.puuid, ign: l?.gameName ?? null, displayName })
  }
  return out
}
const targetsOf = (guestId: string | null, userId: string | null): StaffLinkTarget[] => [...(guestId ? [{ guestId }] : []), ...(userId ? [{ userId }] : [])]

export interface TrialTeamStatsDeps {
  /** Match bodies by id from the cache. Missing ids are left out. */
  bodies: (ids: string[]) => Promise<Map<string, unknown>>
  /** For the team games of the members (the Lobby form). */
  lobby: LobbyFormDeps
  now?: () => number
}

const DAY = 86_400_000

/** The trial period as a window (dates are days, the end day included), else the current season. */
export function trialWindow(periodStart: string | null, periodEnd: string | null, now: number): { from: number; to: number } {
  const day = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`)
  if (periodStart && Number.isFinite(day(periodStart))) {
    const end = periodEnd && Number.isFinite(day(periodEnd)) ? day(periodEnd) + DAY : now + 1
    return { from: day(periodStart), to: Math.max(end, day(periodStart) + DAY) }
  }
  return { from: seasonStartMs(now), to: now + 1 }
}

export async function loadTrialTeamStats(sb: SupabaseClient, candidateId: string, deps: TrialTeamStatsDeps): Promise<TrialTeamStats> {
  const now = (deps.now ?? Date.now)()
  const { data: trial, error } = await sb.from('trial_candidates')
    .select('id, group_id, user_id, guest_id, display_name, role, period_start, period_end').eq('id', candidateId).maybeSingle()
  if (error) fail(error, 'read trial')
  if (!trial) throw new Error('NOT_FOUND')
  const t = trial as {
    id: string; group_id: string; user_id: string | null; guest_id: string | null; display_name: string
    role: TrialRoleKey | null; period_start: string | null; period_end: string | null
  }
  const window = trialWindow(t.period_start, t.period_end, now)

  let displayName = t.display_name
  let ign: string | null = null
  let puuid: string | null = null
  const ownIds = new Set<string>()

  const [guestRes, gamesRes, memberRes, membersRes, shared, lobby, rows] = await Promise.all([
    t.guest_id ? sb.from('group_guest_players').select('display_name, game_name, puuid, puuid_status').eq('id', t.guest_id).maybeSingle() : Promise.resolve({ data: null }),
    t.guest_id ? sb.from('group_guest_games').select('match_id, played_at').eq('guest_id', t.guest_id).limit(2000) : Promise.resolve({ data: [] }),
    t.user_id ? sb.from('group_members').select('display_name, riot_id, puuid, puuid_status').eq('group_id', t.group_id).eq('user_id', t.user_id).maybeSingle() : Promise.resolve({ data: null }),
    sb.from('group_members').select('user_id, puuid, puuid_status').eq('group_id', t.group_id),
    getSharedTeam(sb, t.group_id, { pools: false, drafts: false }).catch(() => ({ roster: [] })),
    loadLobbyForm(sb, t.group_id, deps.lobby).catch(() => null),
    listGroupCustomGames(sb, t.group_id).catch(() => []),
  ])
  const staffLinks = await listGroupStaffLinks(sb, t.group_id).catch(() => [] as StaffLinkedAccount[])

  const g = guestRes.data as { display_name: string; game_name: string; puuid: string | null; puuid_status: string | null } | null
  if (g) {
    displayName = g.display_name || displayName
    ign = g.game_name
    if (g.puuid && g.puuid_status === 'verified') puuid = g.puuid
  }
  for (const r of (gamesRes.data ?? []) as Array<{ match_id: string; played_at: string | null }>) ownIds.add(r.match_id)
  const m = memberRes.data as { display_name: string | null; riot_id: string | null; puuid: string | null; puuid_status: string | null } | null
  if (m) {
    displayName = m.display_name || displayName
    ign ??= m.riot_id ? m.riot_id.split('#')[0] : null
    if (m.puuid && m.puuid_status === 'verified') puuid ??= m.puuid
    for (const id of lobby?.players.find((p) => p.userId === t.user_id)?.matchIds ?? []) ownIds.add(id)
  }

  // The published roster (own team, not a scouted one), each player with a verified account when the roster has none.
  const verified = new Map(((membersRes.data ?? []) as Array<{ user_id: string; puuid: string | null; puuid_status: string | null }>)
    .filter((x) => x.puuid && x.puuid_status === 'verified').map((x) => [x.user_id, x.puuid as string]))
  const roster: TeamRosterRef[] = (shared.roster as Array<{ id: string; userId: string | null; displayName: string; ign: string | null; role: string; status: string; puuid: string | null; scoutingId: string | null }>)
    .filter((r) => !r.scoutingId)
    .map((r) => ({ id: r.id, displayName: r.displayName, ign: r.ign, puuid: r.puuid ?? (r.userId ? verified.get(r.userId) ?? null : null), role: r.role as TrialRoleKey, status: r.status }))
  const rosterPuuids = new Set(roster.map((r) => r.puuid).filter(Boolean))
  const rosterIds = new Set<string>()
  for (const p of lobby?.players ?? []) if (p.key && rosterPuuids.has(p.key)) for (const id of p.matchIds) rosterIds.add(id)

  const bodies = await deps.bodies([...new Set([...ownIds, ...rosterIds])])
  const customs = rows.map((r) => fromGroupRow(r, t.group_id))
  const pick = (ids: Set<string>) => [...ids].map((id) => bodies.get(id)).filter((b) => b != null)
  return trialTeamStats(
    { id: t.id, displayName, ign, puuid, alts: linkedIdentities(staffLinks, targetsOf(t.guest_id, t.user_id), displayName, puuid) },
    { riot: pick(ownIds), customs },
    { window, role: t.role, roster, rosterGames: { riot: pick(rosterIds), customs }, now },
  )
}

/**
 * Essais › Comparer (12/12): the team stats of 2 to 4 players over ONE window, the same calculation as a trial file
 * (trialTeamStats, no reference asked). A trial file is read under RLS (owner, coach, manager, analyst): a file I cannot
 * see is left out. A roster player is a row of the group's own published roster (team_rosters, not a scouted one).
 * Match bodies from `deps.bodies` (desktop: MatchCache only; web: tab LRU then the proxy's R2 store): no Riot call.
 */
export async function loadTrialCompare(
  sb: SupabaseClient, groupId: string, refs: readonly ComparePlayerRef[], window: { from: number; to: number }, deps: TrialTeamStatsDeps,
): Promise<TrialCompareResult> {
  const now = (deps.now ?? Date.now)()
  const trialIds = refs.flatMap((r) => (r.kind === 'trial' ? [r.candidateId] : []))
  const [trialsRes, membersRes, shared, lobby, rows] = await Promise.all([
    trialIds.length ? sb.from('trial_candidates').select('id, group_id, user_id, guest_id, display_name').eq('group_id', groupId).in('id', trialIds) : Promise.resolve({ data: [], error: null }),
    sb.from('group_members').select('user_id, display_name, riot_id, puuid, puuid_status').eq('group_id', groupId),
    getSharedTeam(sb, groupId, { pools: false, drafts: false }).catch(() => ({ roster: [] })),
    loadLobbyForm(sb, groupId, deps.lobby).catch(() => null),
    listGroupCustomGames(sb, groupId).catch(() => []),
  ])
  if (trialsRes.error) fail(trialsRes.error, 'read trials')
  const staffLinks = await listGroupStaffLinks(sb, groupId).catch(() => [] as StaffLinkedAccount[])
  const trials = (trialsRes.data ?? []) as Array<{ id: string; user_id: string | null; guest_id: string | null; display_name: string }>
  const guestIds = trials.map((t) => t.guest_id).filter((x): x is string => !!x)
  const [guestsRes, guestGamesRes] = await Promise.all([
    guestIds.length ? sb.from('group_guest_players').select('id, display_name, game_name, puuid, puuid_status').in('id', guestIds) : Promise.resolve({ data: [] }),
    guestIds.length ? sb.from('group_guest_games').select('guest_id, match_id').in('guest_id', guestIds).limit(5000) : Promise.resolve({ data: [] }),
  ])
  const guests = new Map(((guestsRes.data ?? []) as Array<{ id: string; display_name: string; game_name: string; puuid: string | null; puuid_status: string | null }>).map((g) => [g.id, g]))
  const guestGames = new Map<string, string[]>()
  for (const r of (guestGamesRes.data ?? []) as Array<{ guest_id: string; match_id: string }>) guestGames.set(r.guest_id, [...(guestGames.get(r.guest_id) ?? []), r.match_id])
  const members = new Map(((membersRes.data ?? []) as Array<{ user_id: string; display_name: string | null; riot_id: string | null; puuid: string | null; puuid_status: string | null }>).map((m) => [m.user_id, m]))
  const lobbyIdsOf = (userId: string | null, puuid: string | null) =>
    lobby?.players.find((p) => (userId && p.userId === userId) || (puuid && p.key === puuid))?.matchIds ?? []

  type Built = { key: string; player: { id: string; displayName: string; ign: string | null; puuid: string | null; alts: StatsIdentity[] }; ids: string[] }
  const built: Built[] = []
  for (const ref of refs) {
    if (ref.kind === 'trial') {
      const t = trials.find((x) => x.id === ref.candidateId)
      if (!t) continue
      let displayName = t.display_name
      let ign: string | null = null
      let puuid: string | null = null
      const ids = new Set<string>()
      const g = t.guest_id ? guests.get(t.guest_id) : undefined
      if (g) {
        displayName = g.display_name || displayName
        ign = g.game_name
        if (g.puuid && g.puuid_status === 'verified') puuid = g.puuid
        for (const id of guestGames.get(g.id) ?? []) ids.add(id)
      }
      const m = t.user_id ? members.get(t.user_id) : undefined
      if (m) {
        displayName = m.display_name || displayName
        ign ??= m.riot_id ? m.riot_id.split('#')[0] : null
        if (m.puuid && m.puuid_status === 'verified') puuid ??= m.puuid
        for (const id of lobbyIdsOf(t.user_id, null)) ids.add(id)
      }
      built.push({ key: refKey(ref), player: { id: t.id, displayName, ign, puuid, alts: linkedIdentities(staffLinks, targetsOf(t.guest_id, t.user_id), displayName, puuid) }, ids: [...ids] })
    } else {
      const r = (shared.roster as Array<{ id: string; userId: string | null; displayName: string; ign: string | null; puuid: string | null; scoutingId: string | null }>)
        .find((x) => x.id === ref.rosterId && !x.scoutingId)
      if (!r) continue
      const m = r.userId ? members.get(r.userId) : undefined
      const puuid = r.puuid ?? (m?.puuid && m.puuid_status === 'verified' ? m.puuid : null)
      built.push({ key: refKey(ref), player: { id: r.id, displayName: r.displayName, ign: r.ign, puuid, alts: linkedIdentities(staffLinks, targetsOf(null, r.userId), r.displayName, puuid) }, ids: lobbyIdsOf(r.userId, puuid) })
    }
  }

  const bodies = await deps.bodies([...new Set(built.flatMap((b) => b.ids))])
  const customs = rows.map((r) => fromGroupRow(r, groupId))
  return {
    window,
    players: built.map((b) => {
      const s = trialTeamStats(b.player, { riot: b.ids.map((id) => bodies.get(id)).filter((x) => x != null), customs }, { window, now })
      return { key: b.key, displayName: b.player.displayName, games: s.games, sources: s.sources, avgDurationSec: s.avgDurationSec, stats: s.stats }
    }),
  }
}
