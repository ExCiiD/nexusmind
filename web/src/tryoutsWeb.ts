import { sb, currentUserId } from './supabase'
import * as core from '@/lib/tryoutsCore'
import * as trials from '@/lib/trialsCore'
import type { TrialsApi } from '@/lib/trials'
import { loadSoloqGames, soloqTargetOf, soloqTargetOfRoster, type SoloqTarget } from '@/lib/trialSoloqCore'
import { getRankedSoloIdsSince } from './riotWeb'
import { matchBodies } from './teamStatsWeb'
import { loadTrialCompare, loadTrialTeamStats } from '@/lib/trialTeamStatsData'
import { lobbyDeps } from './refonteDataWeb'
import * as riot from './riotWeb'
import { detectGuestGames, listTeamGuests, type GuestDetectDeps } from '@/lib/guestDetectData'
import type { GuestAddResult } from '@/lib/trials'

/**
 * Tryouts, guest players, starters / subs and the team stats selection on the web (29/11/2026,
 * docs/contracts/tryouts.md): the same cores as the desktop (electron/main/cloud/tryouts.ts). 30/11: guestDetectGames
 * runs the shared detection (src/lib/guestDetectData.ts) with sources a (session games) and b (Riot flex lists, in the
 * background through the proxy); the web has no match cache to scan (source c is the desktop's). Spread into the
 * web's window.api (web/src/api.ts) next to the older trials* methods.
 */
type TryoutsWebApi = Omit<TrialsApi, 'trialsList' | 'trialsCreate' | 'trialsSetStatus' | 'trialsDelete' | 'trialsAddEvaluation' | 'trialsAddEvaluations' | 'trialsDeleteEvaluation'>

export const tryoutsWebApi: TryoutsWebApi = {
  trialsUpdate: (id, patch) => trials.updateCandidate(sb, id, patch),
  trialsInvite: (groupId, input) => trials.inviteCandidate(sb, groupId, input),
  rosterList: (groupId) => core.listRoster(sb, groupId),
  groupRosterList: (groupId) => core.listGroupRoster(sb, groupId),
  rosterSetRoles: (groupId, target, roles) => core.setRosterRoles(sb, groupId, target, roles),
  rosterSetLineup: (groupId, target, lineup) => core.setLineup(sb, groupId, target, lineup),
  guestsList: (groupId) => core.listGuests(sb, groupId),
  teamGuestsList: async (groupId) => listTeamGuests(sb, groupId, await currentUserId()),
  guestAdd: async (groupId, input) => withCatchUp(groupId, await core.addGuest(sb, groupId, input)),
  guestUpdate: (guestId, patch) => core.updateGuest(sb, guestId, patch),
  guestRemove: (guestId) => core.removeGuest(sb, guestId),
  guestConfirmMerge: (guestId, userId) => core.confirmGuestMerge(sb, guestId, userId),
  guestUndoMerge: (guestId) => core.undoGuestMerge(sb, guestId),
  guestResolve: (guestId) => core.resolveGuest(sb, guestId),
  guestGamesList: (groupId) => core.listGuestGames(sb, groupId),
  guestDetectGames: (groupId) => guestDetectGames(groupId),
  trialsSoloqGames: async (candidateId, opts) => soloqPage(await soloqTargetOf(sb, candidateId), opts ?? {}),
  rosterSoloqGames: async (groupId, rosterId, opts) => soloqPage(await soloqTargetOfRoster(sb, groupId, rosterId), opts ?? {}),
  trialsTeamStats: (candidateId) => loadTrialTeamStats(sb, candidateId, { bodies: bodiesByRegion, lobby: lobbyDeps }),
  // 12/12 (Essais › Comparer): same core as the desktop; bodies from the tab's LRU, then the proxy's R2 store.
  trialsCompare: (groupId, players, window) => loadTrialCompare(sb, groupId, players, window, { bodies: bodiesByRegion, lobby: lobbyDeps }),
  statsSelectionGet: async (groupId) => core.getStatsSelection(sb, await currentUserId(), groupId),
  statsSelectionSet: async (groupId, keys) => core.setStatsSelection(sb, await currentUserId(), groupId, keys),
}

// Same core as the desktop. Bodies from the tab's LRU (shared with the team stats), then the proxy (R2 store, then Riot).
function soloqPage(target: SoloqTarget, opts: { offset?: number; refresh?: boolean }) {
  return loadSoloqGames({
    listIds: (puuid, platform, start, count, sinceSec) => getRankedSoloIdsSince(puuid, platform ?? 'EUW1', start, count, sinceSec),
    bodies: (ids, platform) => matchBodies(new Map([[platform ?? ids[0]?.split('_')[0] ?? 'EUW1', ids]])),
  }, target, opts)
}

function bodiesByRegion(ids: string[]) {
  const byRegion = new Map<string, string[]>()
  for (const id of ids) { const p = id.split('_')[0] || 'EUW1'; byRegion.set(p, [...(byRegion.get(p) ?? []), id]) }
  return matchBodies(byRegion)
}

const detectDeps: GuestDetectDeps = {
  listIds: async (puuid, platform, _queue, sinceSec) => {
    const out: string[] = []
    for (let page = 0; page < LIST_PAGES; page++) {
      const ids = await riot.getQueueIdsSince(puuid, platform, 440, page * 100, 100, sinceSec, riot.BACKGROUND)
      out.push(...ids)
      if (ids.length < 100) break
    }
    return out
  },
  bodies: lobbyDeps.bodies,
}
/** Riot id list pages per account (100 ids each), the same as the desktop. */
const LIST_PAGES = 10

const inFlight = new Map<string, ReturnType<typeof detectGuestGames>>()
/** One run per group at a time (the desktop does the same). */
function guestDetectGames(groupId: string): ReturnType<typeof detectGuestGames> {
  const running = inFlight.get(groupId)
  if (running) return running
  const p = currentUserId().then((uid) => detectGuestGames(sb, groupId, uid, detectDeps)).finally(() => inFlight.delete(groupId))
  inFlight.set(groupId, p)
  return p
}

/** Catch-up right after an add, as on the desktop: best effort, an error never fails the add itself. */
async function withCatchUp(groupId: string, added: GuestAddResult): Promise<GuestAddResult> {
  if (!added.guest.puuid) return added
  const r = await guestDetectGames(groupId).catch(() => null)
  return { ...added, gamesFound: r?.found ?? 0 }
}
