import { sb, currentUserId } from './supabase'
import * as core from '@/lib/tryoutsCore'
import * as trials from '@/lib/trialsCore'
import type { TrialsApi } from '@/lib/trials'
import { loadSoloqGames, soloqTargetOf } from '@/lib/trialSoloqCore'
import { getRankedSoloIdsSince } from './riotWeb'
import { matchBodies } from './teamStatsWeb'
import { loadTrialTeamStats } from '@/lib/trialTeamStatsData'
import { lobbyDeps } from './refonteDataWeb'

/**
 * Tryouts, guest players, starters / subs and the team stats selection on the web (29/11/2026,
 * docs/contracts/tryouts.md): the same cores as the desktop (electron/main/cloud/tryouts.ts). The web has no match
 * cache to scan: guestDetectGames finds nothing here, the games the staff's desktop recorded are read with
 * guestGamesList / trialsList. Spread into the web's window.api (web/src/api.ts) next to the older trials* methods.
 */
type TryoutsWebApi = Omit<TrialsApi, 'trialsList' | 'trialsCreate' | 'trialsSetStatus' | 'trialsDelete' | 'trialsAddEvaluation' | 'trialsDeleteEvaluation'>

export const tryoutsWebApi: TryoutsWebApi = {
  trialsUpdate: (id, patch) => trials.updateCandidate(sb, id, patch),
  trialsInvite: (groupId, input) => trials.inviteCandidate(sb, groupId, input),
  rosterList: (groupId) => core.listRoster(sb, groupId),
  groupRosterList: (groupId) => core.listGroupRoster(sb, groupId),
  rosterSetRoles: (groupId, target, roles) => core.setRosterRoles(sb, groupId, target, roles),
  rosterSetLineup: (groupId, target, lineup) => core.setLineup(sb, groupId, target, lineup),
  guestsList: (groupId) => core.listGuests(sb, groupId),
  guestAdd: (groupId, input) => core.addGuest(sb, groupId, input),
  guestUpdate: (guestId, patch) => core.updateGuest(sb, guestId, patch),
  guestRemove: (guestId) => core.removeGuest(sb, guestId),
  guestConfirmMerge: (guestId, userId) => core.confirmGuestMerge(sb, guestId, userId),
  guestUndoMerge: (guestId) => core.undoGuestMerge(sb, guestId),
  guestResolve: (guestId) => core.resolveGuest(sb, guestId),
  guestGamesList: (groupId) => core.listGuestGames(sb, groupId),
  guestDetectGames: async () => ({ scanned: 0, found: 0, recorded: 0 }),
  // Same core as the desktop. Bodies from the tab's LRU (shared with the team stats), then the proxy (R2 store, then Riot).
  trialsSoloqGames: async (candidateId, opts) => loadSoloqGames({
    listIds: (puuid, platform, start, count, sinceSec) => getRankedSoloIdsSince(puuid, platform ?? 'EUW1', start, count, sinceSec),
    bodies: (ids, platform) => matchBodies(new Map([[platform ?? ids[0]?.split('_')[0] ?? 'EUW1', ids]])),
  }, await soloqTargetOf(sb, candidateId), opts ?? {}),
  trialsTeamStats: (candidateId) => loadTrialTeamStats(sb, candidateId, {
    bodies: (ids) => {
      const byRegion = new Map<string, string[]>()
      for (const id of ids) { const p = id.split('_')[0] || 'EUW1'; byRegion.set(p, [...(byRegion.get(p) ?? []), id]) }
      return matchBodies(byRegion)
    },
    lobby: lobbyDeps,
  }),
  statsSelectionGet: async (groupId) => core.getStatsSelection(sb, await currentUserId(), groupId),
  statsSelectionSet: async (groupId, keys) => core.setStatsSelection(sb, await currentUserId(), groupId, keys),
}
