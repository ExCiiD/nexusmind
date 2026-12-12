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
import { loadSoloqGames, soloqTargetOf, soloqTargetOfRoster, type SoloqTarget } from '../../../src/lib/trialSoloqCore'
import { getMatchIdsPage } from '../riotClient'
import { getMatchesBulkCached } from '../ipc/team.ipc'
import { loadTrialCompare, loadTrialTeamStats } from '../../../src/lib/trialTeamStatsData'
import type { ComparePlayerRef } from '../../../src/lib/trialCompare'
import { lobbyDeps } from '../refonteData'
import { withRiotPriority } from '../riotPriority'
import { findGuestsInMatch } from '../../../src/lib/tryoutsLogic'
import { detectGuestGames, listTeamGuests } from '../../../src/lib/guestDetectData'
import type {
  GuestAddResult, GuestDetectResult, GuestGame, GuestPatch, GuestPlayer, Lineup, NewGuestInput, RosterRole, TrialCandidatePatch,
} from '../../../src/lib/trials'

/** A cached match body is a few dozen KB: read them in pages, never the whole cache at once. */
const SCAN_PAGE = 200
/** Riot id list pages per account (100 ids each) for the detection's source b. */
const LIST_PAGES = 10

const inFlight = new Map<string, Promise<GuestDetectResult>>()

/**
 * 30/11: the shared detection (src/lib/guestDetectData.ts, sources a session games, b Riot flex lists, c this PC's
 * cache). Records the new games when I am owner, coach or manager (otherwise only counts them). One run per group at
 * a time.
 */
export function guestDetectGames(groupId: string): Promise<GuestDetectResult> {
  const running = inFlight.get(groupId)
  if (running) return running
  const p = detect(groupId).finally(() => inFlight.delete(groupId))
  inFlight.set(groupId, p)
  return p
}

async function detect(groupId: string): Promise<GuestDetectResult> {
  const uid = await requireSessionUserId()
  return withRiotPriority('background', () => detectGuestGames(getSupabase(), groupId, uid, {
    listIds: async (puuid, platform, _queue, sinceSec) => {
      const out: string[] = []
      for (let page = 0; page < LIST_PAGES; page++) {
        const ids = await getMatchIdsPage(puuid, platform, 440, sinceSec, page * 100, 100)
        out.push(...ids)
        if (ids.length < 100) break
      }
      return out
    },
    bodies: lobbyDeps.bodies,
    localScan,
  }))
}

/**
 * Source c: the guests in the flex and custom matches of this PC's cache. Only matches whose JSON holds a guest's
 * puuid are read (SQLite LIKE, then parsed and checked participant by participant).
 */
async function localScan(open: GuestPlayer[], groupPuuids: ReadonlySet<string>, teammateGuests: ReadonlySet<string>): Promise<{ scanned: number; hits: GuestGame[] }> {
  const prisma = getPrisma()
  const hits: GuestGame[] = []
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
      hits.push(...findGuestsInMatch(match as never, open, groupPuuids, { teammateGuests }))
    }
    if (rows.length < SCAN_PAGE) break
    cursor = rows[rows.length - 1].id
  }
  return { scanned, hits }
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
/** 30/11 (decision 1): the guests that count as players of the team (starter, sub, active trial). */
export const teamGuestsList = async (groupId: string) => listTeamGuests(getSupabase(), groupId, await requireSessionUserId())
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

/** 12/12 (Essais › Comparer): the players' team stats over one window, MatchCache only (no Riot call). */
export function trialsCompare(groupId: string, players: ComparePlayerRef[], window: { from: number; to: number }) {
  return withRiotPriority('interactive', () => loadTrialCompare(getSupabase(), groupId, players, window, { bodies: cachedBodies, lobby: lobbyDeps }))
}

export async function trialsSoloqGames(candidateId: string, opts: { offset?: number; refresh?: boolean } = {}) {
  return soloqPage(await soloqTargetOf(getSupabase(), candidateId), opts)
}

/** 12/12: the SoloQ page of a row of the group's roster (a sub, the starter). */
export async function rosterSoloqGames(groupId: string, rosterId: string, opts: { offset?: number; refresh?: boolean } = {}) {
  return soloqPage(await soloqTargetOfRoster(getSupabase(), groupId, rosterId), opts)
}

function soloqPage(target: SoloqTarget, opts: { offset?: number; refresh?: boolean }) {
  return loadSoloqGames({
    listIds: (puuid, platform, start, count, sinceSec) => getMatchIdsPage(puuid, platform ?? 'EUW1', 420, sinceSec, start, count),
    bodies: (ids, platform) => getMatchesBulkCached(ids, platform ?? ids[0]?.split('_')[0] ?? 'EUW1'),
  }, target, opts)
}
