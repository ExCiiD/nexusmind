/**
 * Finding the games a guest (no Ascend account) played with the team, the same on the desktop and the web (30/11,
 * docs/contracts/tryouts-guests-everywhere.md § 6). Before this, only a staff desktop found them, in its own match
 * cache. Three sources, current season only:
 *  a. the team games the database already holds: team_session_games.match_json (zero Riot call);
 *  b. Riot (staff only, Cyber D1): each account's flex (440) ids of the season, guests and members. A guest's id listed for enough players
 *     of the group is a candidate; only the candidates' bodies are read (cache first). Riot lists no private custom
 *     game by account: the scrims come from a and c;
 *  c. the desktop's MatchCache scan (deps.localScan), kept.
 * Each match is checked by findGuestsInMatch (puuid only, team queues, remakes out, at least one real member on the
 * guest's side). Decision 1 (30/11): a guest counts as a player of the group for that rule when starter, sub or on an
 * active trial (guestCountsForTeam). Recorded with record_guest_games (owner, coach, manager; the RPC checks again),
 * details included (champion, K/D/A, teammates). The scrim / tournament rows (team_custom_games) have no Riot match
 * id: they are matched by name where the stats are computed, never recorded here.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { listGuestGames, listGuests, readRosterMembers, recordGuestGames } from './tryoutsCore'
import {
  MIN_GROUP_TEAMMATES, detectionMemberPuuids, findGuestsInMatch, guestCountsForTeam, hasGameDetails,
  type MatchForDetection,
} from './tryoutsLogic'
import { seasonStartMs } from './lobbyFormCore'
import { listGroupStaffLinks, staffLinkedPuuidsOf, type StaffLinkedAccount } from './staffLinkedAccountsCore'
import type { GuestDetectResult, GuestGame, GuestPlayer } from './trials'

export interface GuestDetectDeps {
  /** One queue's match ids of an account since `sinceSec` (every page, newest first). Cached by the caller or here. */
  listIds: (puuid: string, platform: string, queue: number, sinceSec: number) => Promise<string[]>
  /** Match bodies by id, cache first. Missing ids are left out. */
  bodies: (ids: string[]) => Promise<Map<string, unknown>>
  /** Source c, desktop only: the guests found in the local match cache. */
  localScan?: (guests: GuestPlayer[], groupPuuids: ReadonlySet<string>, teammateGuests: ReadonlySet<string>) => Promise<{ scanned: number; hits: GuestGame[] }>
  now?: () => number
}

const TEAM_LIST_QUEUES = [440] as const
const STAFF_ROSTER = ['owner', 'coach', 'manager']
const TRIAL_READERS = ['owner', 'coach', 'manager', 'analyst']
export const ID_LIST_TTL_MS = 5 * 60_000

const idLists = new Map<string, { at: number; ids: Promise<string[]> }>()
function cachedIds(deps: GuestDetectDeps, puuid: string, platform: string, queue: number, sinceSec: number, now: number): Promise<string[]> {
  const key = `${puuid}|${platform}|${queue}|${sinceSec}`
  const hit = idLists.get(key)
  if (hit && now - hit.at < ID_LIST_TTL_MS) return hit.ids
  const ids = deps.listIds(puuid, platform, queue, sinceSec)
  const entry = { at: now, ids }
  idLists.set(key, entry)
  ids.catch(() => { if (idLists.get(key) === entry) idLists.delete(key) })
  return ids
}

export function resetGuestDetectCacheForTests(): void { idLists.clear() }

/** My roles in the group (role and staff roles), [] when not a member. */
async function myRoles(sb: SupabaseClient, groupId: string, uid: string): Promise<string[]> {
  const { data } = await sb.from('group_members').select('role, staff_roles').eq('group_id', groupId).eq('user_id', uid).maybeSingle()
  const me = data as { role?: string; staff_roles?: string[] | null } | null
  return [me?.role, ...(me?.staff_roles ?? [])].filter(Boolean) as string[]
}

/** guest id → trial status, or null when I may not read the trials (a player: RLS hides them). */
export async function readTrialStatuses(sb: SupabaseClient, groupId: string, roles: readonly string[]): Promise<Map<string, string> | null> {
  if (!roles.some((r) => TRIAL_READERS.includes(r))) return null
  const { data, error } = await sb.from('trial_candidates').select('guest_id, status').eq('group_id', groupId)
  if (error) return null
  const out = new Map<string, string>()
  for (const r of (data ?? []) as Array<{ guest_id: string | null; status: string }>) if (r.guest_id) out.set(r.guest_id, r.status)
  return out
}

/** The group's guests that count as players of the team (decision 1), for the caller (uid). */
export async function listTeamGuests(sb: SupabaseClient, groupId: string, uid: string): Promise<GuestPlayer[]> {
  const [guests, roles] = await Promise.all([listGuests(sb, groupId), myRoles(sb, groupId, uid)])
  const trials = await readTrialStatuses(sb, groupId, roles)
  return guests.filter((g) => guestCountsForTeam(g, trials))
}

/** Source a: the group's session games stored with their body. */
async function sessionBodies(sb: SupabaseClient, groupId: string): Promise<unknown[]> {
  const { data: sessions } = await sb.from('team_sessions').select('id').eq('group_id', groupId)
  const ids = ((sessions ?? []) as Array<{ id: string }>).map((s) => s.id)
  const out: unknown[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await sb.from('team_session_games').select('match_json').in('session_id', ids.slice(i, i + 100)).eq('status', 'fetched')
    for (const r of (data ?? []) as Array<{ match_json: unknown }>) if (r.match_json) out.push(r.match_json)
  }
  return out
}

/**
 * Source b, pure: the ids of `guestIds` listed for at least `minTeammates` other players of the group, one of them a
 * member. `memberLists` / `guestLists`: the other players' id lists.
 */
export function candidateIds(
  guestIds: readonly string[],
  memberLists: ReadonlyArray<readonly string[]>,
  teammateGuestLists: ReadonlyArray<readonly string[]>,
  minTeammates = MIN_GROUP_TEAMMATES,
): string[] {
  const members = memberLists.map((l) => new Set(l))
  const guests = teammateGuestLists.map((l) => new Set(l))
  return [...new Set(guestIds)].filter((id) => {
    const m = members.filter((s) => s.has(id)).length
    return m >= 1 && m + guests.filter((s) => s.has(id)).length >= minTeammates
  })
}

/** The guests plus one entry per verified account the staff linked to each (same guest id, that account's puuid). Pure. */
export function withLinkedGuestAccounts(guests: readonly GuestPlayer[], links: readonly StaffLinkedAccount[]): GuestPlayer[] {
  const out: GuestPlayer[] = [...guests]
  const known = new Set(guests.map((g) => g.puuid))
  for (const g of guests) {
    for (const a of staffLinkedPuuidsOf(links, { guestId: g.id })) {
      if (known.has(a.puuid)) continue
      known.add(a.puuid)
      out.push({ ...g, puuid: a.puuid, platform: a.platform || g.platform })
    }
  }
  return out
}

export async function detectGuestGames(sb: SupabaseClient, groupId: string, uid: string, deps: GuestDetectDeps): Promise<GuestDetectResult> {
  const now = (deps.now ?? Date.now)()
  const seasonStart = seasonStartMs(now)
  const sinceSec = Math.floor(seasonStart / 1000)
  const [members, guests, known, roles, staffLinks] = await Promise.all([
    readRosterMembers(sb, groupId), listGuests(sb, groupId), listGuestGames(sb, groupId), myRoles(sb, groupId, uid),
    listGroupStaffLinks(sb, groupId).catch(() => [] as StaffLinkedAccount[]),
  ])
  const own = guests.filter((g) => !g.mergedUserId && g.puuid)
  if (own.length === 0) return { scanned: 0, found: 0, recorded: 0 }
  // 12/12 (comptes reliés par le staff): each verified account the staff linked to a guest IS that guest (same id, so
  // its games are recorded for the guest), and each one linked to a member who plays counts as that member.
  const open = withLinkedGuestAccounts(own, staffLinks)
  const trials = await readTrialStatuses(sb, groupId, roles)
  const groupPuuids = detectionMemberPuuids(members, guests)
  for (const m of members) {
    if (!m.userId || !m.puuid || !groupPuuids.has(m.puuid)) continue
    for (const a of staffLinkedPuuidsOf(staffLinks, { userId: m.userId })) groupPuuids.add(a.puuid)
  }
  const teammateGuests = new Set(open.filter((g) => guestCountsForTeam(g, trials)).map((g) => g.puuid as string))
  const knownKeys = new Set(known.filter(hasGameDetails).map((g) => `${g.guestId}|${g.matchId}`))
  const recordedKeys = new Set(known.map((g) => `${g.guestId}|${g.matchId}`))

  const found = new Map<string, GuestGame>()
  let scanned = 0
  const check = (body: unknown) => {
    scanned++
    for (const hit of findGuestsInMatch(body as MatchForDetection, open, groupPuuids, { teammateGuests })) {
      const k = `${hit.guestId}|${hit.matchId}`
      if (knownKeys.has(k) || found.has(k)) continue
      if (!hit.playedAt || Date.parse(hit.playedAt) < seasonStart) continue
      found.set(k, hit)
    }
  }

  // a. The session games.
  const seen = new Set<string>()
  for (const body of await sessionBodies(sb, groupId).catch(() => [])) {
    const id = (body as MatchForDetection)?.metadata?.matchId
    if (id) seen.add(id)
    check(body)
  }

  // b. Riot id lists: every guest and member, flex, current season. A list failing only drops that account.
  // Cyber D1: staff only (owner, coach, manager). A player cannot record the games, so never spends Riot quota here.
  const canRecord = roles.some((r) => STAFF_ROSTER.includes(r))
  const platform = open[0].platform || 'EUW1'
  const listOf = async (puuid: string, plat: string) => (await Promise.all(TEAM_LIST_QUEUES.map((q) =>
    cachedIds(deps, puuid, plat, q, sinceSec, now).catch(() => [] as string[])))).flat()
  const [memberLists, guestLists] = !canRecord ? [[], []] as [string[][], Array<readonly [GuestPlayer, string[]]>] : await Promise.all([
    Promise.all([...groupPuuids].map((p) => listOf(p, platform))),
    Promise.all(open.map(async (g) => [g, await listOf(g.puuid as string, g.platform || platform)] as const)),
  ])
  const wanted = new Set<string>()
  for (const [g, ids] of guestLists) {
    const others = guestLists.filter(([o]) => o.id !== g.id && teammateGuests.has(o.puuid as string)).map(([, l]) => l)
    for (const id of candidateIds(ids, memberLists, others)) {
      if (!seen.has(id) && !knownKeys.has(`${g.id}|${id}`)) wanted.add(id)
    }
  }
  if (wanted.size) for (const body of (await deps.bodies([...wanted]).catch(() => new Map<string, unknown>())).values()) check(body)

  // c. The desktop's own cache.
  if (deps.localScan) {
    const local = await deps.localScan(open, groupPuuids, teammateGuests).catch(() => ({ scanned: 0, hits: [] as GuestGame[] }))
    scanned += local.scanned
    for (const hit of local.hits) {
      const k = `${hit.guestId}|${hit.matchId}`
      if (knownKeys.has(k) || found.has(k) || !hit.playedAt || Date.parse(hit.playedAt) < seasonStart) continue
      found.set(k, hit)
    }
  }

  const list = [...found.values()]
  const recorded = canRecord && list.length > 0 ? await recordGuestGames(sb, groupId, list) : 0
  // `found` counts the new games only, not the old ones sent again for their details.
  return { scanned, found: list.filter((g) => !recordedKeys.has(`${g.guestId}|${g.matchId}`)).length, recorded }
}
