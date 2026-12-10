import { sb, currentUserId } from './supabase'
import * as core from '@/lib/tournamentsCore'
import { bracketProxyGet } from '@/lib/bracketImportCore'
import type { TournamentsApi } from '@/lib/tournaments'

/** The Worker that also serves the bracket import's read-only route (cloudflare/riot-proxy, /bracket/...). */
const PROXY_BASE = ((import.meta.env.WEB_RIOT_PROXY_URL as string | undefined) ?? '').trim().replace(/\/+$/, '')

/**
 * Lot 26 on the web: tournaments and trophy rooms, the same core as the desktop (electron/main/ipc/tournaments.ipc.ts).
 * Spread into the web's window.api (web/src/api.ts).
 */
export const tournamentsWebApi: TournamentsApi = {
  tournamentsList: (groupId) => core.listTournaments(sb, groupId),
  tournamentSaveSeries: (groupId, seriesId, input) => core.saveSeries(sb, groupId, seriesId, input),
  tournamentDeleteSeries: (seriesId) => core.deleteSeries(sb, seriesId),
  tournamentUploadLogo: (groupId, image) => core.uploadTournamentLogo(sb, groupId, image),
  tournamentSave: (groupId, tournamentId, input) => core.saveTournament(sb, groupId, tournamentId, input),
  tournamentsServerV2: () => core.hasTournamentsV2(sb),
  tournamentDelete: (tournamentId) => core.deleteTournament(sb, tournamentId),
  tournamentSetReminder: (tournamentId, weekday, hour) => core.setReminder(sb, tournamentId, weekday, hour),
  tournamentSaveTeam: (tournamentId, teamId, input) => core.saveTeam(sb, tournamentId, teamId, input),
  tournamentDeleteTeam: (teamId) => core.deleteTeam(sb, teamId),
  tournamentSaveMatch: (tournamentId, matchId, input) => core.saveMatch(sb, tournamentId, matchId, input),
  tournamentDeleteMatch: (matchId) => core.deleteMatch(sb, matchId),
  tournamentSaveOtherMatch: (tournamentId, matchId, input) => core.saveOtherMatch(sb, tournamentId, matchId, input),
  tournamentDeleteOtherMatch: (matchId) => core.deleteOtherMatch(sb, matchId),
  tournamentSetResult: (matchId, result, ourScore, theirScore) => core.setResult(sb, matchId, result, ourScore, theirScore),
  tournamentComputeResult: (matchId) => core.computeResult(sb, matchId),
  tournamentSkipWeek: (tournamentId, weekKey) => core.skipWeek(sb, tournamentId, weekKey),
  tournamentFinish: (tournamentId, placeFrom, placeTo) => core.finishTournament(sb, tournamentId, placeFrom, placeTo),
  tournamentImportGet: async (path, range) => bracketProxyGet(PROXY_BASE, (await sb.auth.getSession()).data.session?.access_token ?? null, path, range),
  trophiesOf: (userId) => core.trophiesOf(sb, userId),
  trophiesSetPublic: (isPublic) => core.setTrophiesPublic(sb, isPublic),
  trophiesGetPublic: async () => core.getTrophiesPublic(sb, await currentUserId()),
}
