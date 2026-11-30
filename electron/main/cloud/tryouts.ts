/**
 * Tryouts, guest players, starters / subs and the team stats selection on the desktop (29/11/2026,
 * docs/contracts/tryouts.md). Everything server-side goes through the shared cores (src/lib/tryoutsCore.ts,
 * src/lib/trialsCore.ts), the same calls as the web. Desktop only: guestDetectGames, which looks for the guests in
 * the matches this PC already has in its cache (zero Riot call), and runs right after a guest is added (catch-up of
 * the games already played).
 */
import { getSupabase, requireSessionUserId } from './supabase'
import { getPrisma } from '../database'
import * as core from '../../../src/lib/tryoutsCore'
import * as trials from '../../../src/lib/trialsCore'
import { loadSoloqGames, soloqTargetOf } from '../../../src/lib/trialSoloqCore'
import { getMatchIdsPage } from '../riotClient'
import { getMatchesBulkCached } from '../ipc/team.ipc'
import { loadTrialTeamStats } from '../../../src/lib/trialTeamStatsData'
import { lobbyDeps } from '../refonteData'
import { withRiotPriority } from '../riotPriority'
import { detectionMemberPuuids, findGuestsInMatch, hasGameDetails } from '../../../src/lib/tryoutsLogic'
import type {
  GuestAddResult, GuestDetectResult, GuestGame, GuestPatch, Lineup, NewGuestInput, RosterRole, TrialCandidatePatch,
} from '../../../src/lib/trials'

/** A cached match body is a few dozen KB: read them in pages, never the whole cache at once. */
const SCAN_PAGE = 200
/** Rights to record games (the RPC checks them again). */
const ROSTER_ROLES = ['owner', 'coach', 'manager']

const inFlight = new Map<string, Promise<GuestDetectResult>>()

/**
 * Looks for the group's guests in the flex and custom matches of this PC's cache. Only matches whose JSON holds a
 * guest's puuid are read (SQLite LIKE, then parsed and checked participant by participant). Records the new ones
 * when I am owner, coach or manager (otherwise only counts them). One run per group at a time.
 */
export function guestDetectGames(groupId: string): Promise<GuestDetectResult> {
  const running = inFlight.get(groupId)
  if (running) return running
  const p = detect(groupId).finally(() => inFlight.delete(groupId))
  inFlight.set(groupId, p)
  return p
}

async function detect(groupId: string): Promise<GuestDetectResult> {
  const sb = getSupabase()
  const uid = await requireSessionUserId()
  const [members, guests, known] = await Promise.all([
    core.readRosterMembers(sb, groupId),
    core.listGuests(sb, groupId),
    core.listGuestGames(sb, groupId),
  ])
  const open = guests.filter((g) => !g.mergedUserId && g.puuid)
  if (open.length === 0) return { scanned: 0, found: 0, recorded: 0 }
  // Cyber B1: a member who declares a guest's Riot account does not turn the guest's games into members' games.
  const groupPuuids = detectionMemberPuuids(members, guests)
  // T-6: a game recorded without its details (champion, K/D/A, teammates) is sent again, the RPC completes it.
  const knownKeys = new Set(known.filter(hasGameDetails).map((g) => `${g.guestId}|${g.matchId}`))
  const recordedKeys = new Set(known.map((g) => `${g.guestId}|${g.matchId}`))

  const prisma = getPrisma()
  const found: GuestGame[] = []
  let scanned = 0
  let cursor: string | undefined
  for (;;) {
    const rows = await prisma.matchCache.findMany({
      where: { OR: open.map((g) => ({ matchJson: { contains: g.puuid as string } })) },
      select: { id: true, matchJson: true },
      orderBy: { id: 'asc' },
      take: SCAN_PAGE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    })
    for (const row of rows) {
      scanned++
      let match: unknown
      try { match = JSON.parse(row.matchJson) } catch { continue }
      for (const hit of findGuestsInMatch(match as never, open, groupPuuids)) {
        if (!knownKeys.has(`${hit.guestId}|${hit.matchId}`)) found.push(hit)
      }
    }
    if (rows.length < SCAN_PAGE) break
    cursor = rows[rows.length - 1].id
  }

  const { data: mine } = await sb.from('group_members').select('role, staff_roles').eq('group_id', groupId).eq('user_id', uid).maybeSingle()
  const me = mine as { role?: string; staff_roles?: string[] } | null
  const roles = [me?.role, ...(me?.staff_roles ?? [])].filter(Boolean) as string[]
  const canRecord = roles.some((r) => ROSTER_ROLES.includes(r))
  const recorded = canRecord && found.length > 0 ? await core.recordGuestGames(sb, groupId, found) : 0
  // `found` counts the new games only, not the old ones sent again for their details.
  return { scanned, found: found.filter((g) => !recordedKeys.has(`${g.guestId}|${g.matchId}`)).length, recorded }
}

/** Catch-up right after an add: best effort, an error never fails the add itself. */
async function withCatchUp<T extends GuestAddResult>(groupId: string, added: T): Promise<T> {
  if (!added.guest.puuid) return added
  const r = await guestDetectGames(groupId).catch(() => null)
  return { ...added, gamesFound: r?.found ?? 0 }
}

export const rosterList = (groupId: string) => core.listRoster(getSupabase(), groupId)
export const groupRosterList = (groupId: string) => core.listGroupRoster(getSupabase(), groupId)
export const rosterSetRoles = (groupId: string, target: { userId: string } | { guestId: string }, roles: RosterRole[]) =>
  core.setRosterRoles(getSupabase(), groupId, target, roles)
export const rosterSetLineup = (groupId: string, target: { userId: string } | { guestId: string }, lineup: Lineup | null) =>
  core.setLineup(getSupabase(), groupId, target, lineup)

export const guestsList = (groupId: string) => core.listGuests(getSupabase(), groupId)
export const guestAdd = async (groupId: string, input: NewGuestInput) => withCatchUp(groupId, await core.addGuest(getSupabase(), groupId, input))
export const guestUpdate = (guestId: string, patch: GuestPatch) => core.updateGuest(getSupabase(), guestId, patch)
export const guestRemove = (guestId: string) => core.removeGuest(getSupabase(), guestId)
export const guestConfirmMerge = (guestId: string, userId: string) => core.confirmGuestMerge(getSupabase(), guestId, userId)
export const guestUndoMerge = (guestId: string) => core.undoGuestMerge(getSupabase(), guestId)
export const guestResolve = (guestId: string) => core.resolveGuest(getSupabase(), guestId)
export const guestGamesList = (groupId: string) => core.listGuestGames(getSupabase(), groupId)

export const trialsUpdate = (id: string, patch: TrialCandidatePatch) => trials.updateCandidate(getSupabase(), id, patch)
export const trialsInvite = async (groupId: string, input: trials.TrialInviteInput) =>
  withCatchUp(groupId, await trials.inviteCandidate(getSupabase(), groupId, input))

export const statsSelectionGet = async (groupId: string) => core.getStatsSelection(getSupabase(), await requireSessionUserId(), groupId)
export const statsSelectionSet = async (groupId: string, keys: string[] | null) =>
  core.setStatsSelection(getSupabase(), await requireSessionUserId(), groupId, keys)

/**
 * 29/11: SoloQ tab of a trial file. The rights come from reading the trial file under RLS (soloqTargetOf). One
 * match-ids request (startTime = season start, up to 100 ids), then the bodies from MatchCache first, the missing ones
 * from Riot through the shared in-flight map and the proxy's R2 store. The platform hint is the guest's, the region
 * resolver detects the real one from the puuid (cached 10 min).
 */
/**
 * 30/11: the team stats of a trial file (table, per game, reference, starters). Match bodies from MatchCache only:
 * no Riot call here (the Lobby form and the team stats already cached the team's games).
 */
export function trialsTeamStats(candidateId: string) {
  return withRiotPriority('interactive', () => loadTrialTeamStats(getSupabase(), candidateId, { bodies: cachedBodies, lobby: lobbyDeps }))
}

async function cachedBodies(ids: string[]): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>()
  if (ids.length === 0) return out
  const prisma = getPrisma()
  for (let i = 0; i < ids.length; i += 200) {
    const rows = await prisma.matchCache.findMany({ where: { matchId: { in: ids.slice(i, i + 200) } }, select: { matchId: true, matchJson: true } })
    for (const r of rows) { try { out.set(r.matchId, JSON.parse(r.matchJson)) } catch { /* unreadable: left out */ } }
  }
  return out
}

export async function trialsSoloqGames(candidateId: string, opts: { offset?: number; refresh?: boolean } = {}) {
  const target = await soloqTargetOf(getSupabase(), candidateId)
  return loadSoloqGames({
    listIds: (puuid, platform, start, count, sinceSec) => getMatchIdsPage(puuid, platform ?? 'EUW1', 420, sinceSec, start, count),
    bodies: (ids, platform) => getMatchesBulkCached(ids, platform ?? ids[0]?.split('_')[0] ?? 'EUW1'),
  }, target, opts)
}
