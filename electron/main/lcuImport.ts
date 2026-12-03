/**
 * Custom games from the League client's own match history (lcuCore.ts / lcuClient.ts), 01/12/2026: a game Riot's
 * match-v5 never returns gets its full data from the client, read-only: the 10 players' stats, the teams, and the
 * timeline (gold, XP, positions per minute, kills and objectives with times), so History, Stats and the engine read it
 * like any game. Runs ~30 s after a custom ends (index.ts, onRiotSilent) and for the stuck games of the last 14 days.
 */
import { getPrisma } from './database'
import { readMatch, saveMatch, saveTimeline } from './matchStore'
import { extractPlayerStats } from './riotClient'
import { getChampionIdToKey } from './dataDragon'
import { isRoflMatch } from './roflCore'
import { fillChampExperience, isLcuMatch, lcuGameToMatch, lcuTimelineToV5, matchIdOfLcuGame, riotIdKey } from './lcuCore'
import { applyCustomPositions, isCustomGame } from '../../src/lib/customPositionsCore'
import { lcuGame, lcuRecentGames, lcuTimeline } from './lcuClient'
import { provisionalStartMs } from './strandedGamesCore'
import { knownAppPuuids, knownRosterRoles } from './appPuuids'

export type LcuImportResult =
  | { ok: true; gameId: string; matchId: string; win: boolean; queueType: string; match: any; selfTeamId: 100 | 200 }
  | { ok: false; reason: 'no-game' | 'not-in-client' | 'no-champions' | 'player-not-found' | 'riot-has-it' | 'already-imported' | 'bad-data' }

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toLowerCase()

/** Imports the client's copy of `riotMatchId` into the local game `localGameId` (a provisional `live_…` row or the same id). */
export async function importCustomFromLcu(localGameId: string, riotMatchId: string): Promise<LcuImportResult> {
  const prisma = getPrisma()
  const game = await prisma.game.findUnique({ where: { id: localGameId }, include: { session: { select: { userId: true } } } })
  if (!game) return { ok: false, reason: 'no-game' }
  const cached = await readMatch(prisma, riotMatchId)
  if (cached && !isRoflMatch(cached) && !isLcuMatch(cached)) return { ok: false, reason: 'riot-has-it' }
  const other = await prisma.game.findFirst({ where: { matchId: riotMatchId, NOT: { id: localGameId } }, select: { id: true } })
  if (other) return { ok: false, reason: 'already-imported' }

  const numericId = riotMatchId.split('_')[1]
  const raw = await lcuGame(numericId)
  if (!raw || matchIdOfLcuGame(raw) !== riotMatchId) return { ok: false, reason: 'not-in-client' }
  const keys = await getChampionIdToKey()
  if (Object.keys(keys).length === 0) return { ok: false, reason: 'no-champions' }

  // The player of this PC by Riot ID (the client gives Riot's raw puuid, the app knows its accounts by app ones).
  const user = await prisma.user.findUnique({ where: { id: game.session.userId } })
  const accounts = user ? await prisma.account.findMany({ where: { userId: user.id } }) : []
  const own = [
    ...(user ? [{ puuid: user.puuid, gameName: user.summonerName, tagLine: user.tagLine }] : []),
    ...accounts.map((a) => ({ puuid: a.puuid, gameName: a.gameName ?? '', tagLine: a.tagLine ?? '' })),
  ]
  const ids: any[] = Array.isArray(raw.participantIdentities) ? raw.participantIdentities : []
  let self: { participantId: number; puuid: string } | undefined
  for (const id of ids) {
    const acc = own.find((a) => a.puuid === id?.player?.puuid || (norm(a.gameName) === norm(id?.player?.gameName) && norm(a.tagLine) === norm(id?.player?.tagLine)))
    if (acc && typeof id?.participantId === 'number') { self = { participantId: id.participantId, puuid: acc.puuid }; break }
  }
  if (!self) return { ok: false, reason: 'player-not-found' }

  // The app puuids by Riot ID: the players of this PC's rosters, the members and guests of its groups (verified puuids,
  // 02/12), then this PC's accounts (appPuuids.ts). Only a player unknown to all of them stays lcu-unknown-<n>.
  const appPuuids = await knownAppPuuids(own)
  const selfId = ids.find((x) => x?.participantId === self!.participantId)?.player
  if (selfId) appPuuids.set(riotIdKey(selfId.gameName, selfId.tagLine), self.puuid)

  let match: any
  let timeline: any = null
  try {
    match = lcuGameToMatch(raw, keys, appPuuids)
    const rawTimeline = await lcuTimeline(numericId)
    if (rawTimeline) timeline = lcuTimelineToV5(rawTimeline, match)
    if (timeline) fillChampExperience(match, timeline)
  } catch {
    return { ok: false, reason: 'bad-data' }
  }
  // 03/12: a custom game's positions, deduced again with the timeline (minutes 2-10) and this PC's roster roles.
  if (isCustomGame(match)) {
    const roles = await knownRosterRoles()
    const decisions = applyCustomPositions(match, timeline?.info?.frames ?? null, (p: any) => roles.get(riotIdKey(p.riotIdGameName, p.riotIdTagline)))
    console.log(`[lcu] ${riotMatchId} positions: ${decisions.map((d) => `${d.participantId}=${d.position || '?'}(${d.decidedBy.join('+')})`).join(' ')}`)
  }
  const stats = extractPlayerStats(match, self.puuid)
  if (!stats) return { ok: false, reason: 'player-not-found' }
  const queueType = match.info.gameType === 'CUSTOM_GAME' ? 'custom' : (stats.queueType ?? 'custom')

  // A replay body (or an older client read) is replaced; Riot's own body never is (checked above).
  await saveMatch(prisma, riotMatchId, match)
  if (timeline) await saveTimeline(prisma, riotMatchId, timeline).catch(() => {})
  await prisma.gameDetailedStats.deleteMany({ where: { gameId: game.id } }).catch(() => {})
  await prisma.game.update({
    where: { id: game.id },
    data: {
      matchId: riotMatchId, champion: stats.champion, role: stats.role, kills: stats.kills, deaths: stats.deaths,
      assists: stats.assists, cs: stats.cs, visionScore: stats.visionScore, duration: stats.duration, win: stats.win,
      gameEndAt: stats.gameEndAt, queueType, isSessionEligible: false, opponentChampion: stats.opponentChampion ?? null,
    },
  })
  console.log(`[lcu] game ${game.id} ← ${riotMatchId} from the client (${stats.champion}, ${timeline ? 'with' : 'no'} timeline)`)
  const selfTeamId = match.info.participants.find((p: any) => p.participantId === self!.participantId)?.teamId === 200 ? 200 : 100
  return { ok: true, gameId: game.id, matchId: riotMatchId, win: stats.win, queueType, match, selfTeamId }
}

/** How close (ms) a client game's creation must be to a provisional game's detected start. */
export const LCU_START_TOLERANCE_MS = 5 * 60_000

/** The client game for a provisional game: the nearest creation time within the tolerance. Pure. */
export function pickClientGame(games: Array<{ gameId: number; platformId: string; gameCreation: number }>, startedAtMs: number): { gameId: number; platformId: string } | null {
  let best: { gameId: number; platformId: string; d: number } | null = null
  for (const g of games) {
    const d = Math.abs(g.gameCreation - startedAtMs)
    if (Number.isFinite(d) && d <= LCU_START_TOLERANCE_MS && (!best || d < best.d)) best = { gameId: g.gameId, platformId: g.platformId, d }
  }
  return best ? { gameId: best.gameId, platformId: best.platformId } : null
}

/**
 * The stuck provisional games (Riot never returned them: customs) found in the client's recent history and imported.
 * Calls `onImported` for each (the usual post-game work). Never throws; costs one local request when nothing is stuck.
 */
export async function recoverCustomsFromLcu(onImported: (r: Extract<LcuImportResult, { ok: true }>) => void | Promise<void>): Promise<number> {
  try {
    const prisma = getPrisma()
    const stuck = await prisma.game.findMany({
      where: { matchId: { startsWith: 'live_' }, gameEndAt: { lt: new Date(Date.now() - 60_000), gt: new Date(Date.now() - 14 * 86_400_000) } },
      select: { id: true, matchId: true },
    })
    if (stuck.length === 0) return 0
    const list = await lcuRecentGames(30)
    const games: any[] = Array.isArray(list?.games?.games) ? list.games.games : []
    const candidates = games
      .filter((g) => typeof g?.gameId === 'number' && typeof g?.gameCreation === 'number' && typeof g?.platformId === 'string')
      .map((g) => ({ gameId: g.gameId, platformId: String(g.platformId).toUpperCase(), gameCreation: g.gameCreation }))
    let done = 0
    for (const s of stuck) {
      const start = provisionalStartMs(s.matchId)
      const pick = start !== null ? pickClientGame(candidates, start) : null
      if (!pick) continue
      const r = await importCustomFromLcu(s.id, `${pick.platformId}_${pick.gameId}`)
      if (r.ok) { done++; await Promise.resolve(onImported(r)).catch(() => {}) }
    }
    return done
  } catch (err) {
    console.warn('[lcu] recovery failed:', (err as Error)?.message ?? err)
    return 0
  }
}
