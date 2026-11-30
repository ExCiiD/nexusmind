/**
 * 30/11/2026 (Electron smoke test): Historique listed only the match ids Riot returns through the Ascend proxy, so
 * without a session (or offline, or proxy down) it said "no recent game" while the games were in the local DB. The
 * local games are now merged in: same queue filter as the Riot list, one entry per match, and a game whose match body
 * is not cached and cannot be fetched is shown from its own row. Pure, no IO.
 */
export type QueueFilter = 'soloq' | 'flex' | 'both'

/**
 * The local queue types History lists: those the Riot list covers for that filter (getMatchIdsCached: 420 / 440), plus
 * the custom games (01/12/2026): Riot never lists them, their data comes from the League client (lcuImport.ts).
 */
export function queueTypesFor(filter: QueueFilter | string | null | undefined): string[] {
  if (filter === 'soloq') return ['soloq', 'custom']
  if (filter === 'flex') return ['flex', 'custom']
  return ['soloq', 'flex', 'custom']
}

/** Riot ids first (their order), then the local ones Riot did not return; a provisional `live_` id is never listed. */
export function mergeHistoryIds(riotIds: string[], localIds: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const id of [...riotIds, ...localIds]) {
    if (!id || id.startsWith('live_') || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

export interface LocalGameRow {
  matchId: string
  champion: string
  role: string
  kills: number
  deaths: number
  assists: number
  cs: number
  visionScore: number
  duration: number
  win: boolean
  gameEndAt: Date | string
  opponentChampion: string | null
  queueType: string
}

const QUEUE_ID: Record<string, number> = { soloq: 420, flex: 440, aram: 450, arena: 1700, custom: 0 }

/** The history fields of a game, from its local row (when its match body is neither cached nor reachable). */
export function historyStatsFromGame(g: LocalGameRow) {
  return {
    champion: g.champion,
    role: g.role,
    kills: g.kills,
    deaths: g.deaths,
    assists: g.assists,
    cs: g.cs,
    visionScore: g.visionScore,
    duration: g.duration,
    win: g.win,
    gameEndAt: new Date(g.gameEndAt),
    matchId: g.matchId,
    opponentChampion: g.opponentChampion ?? null,
    queueId: QUEUE_ID[g.queueType] ?? 0,
    gameMode: g.queueType === 'aram' ? 'ARAM' : g.queueType === 'arena' ? 'CHERRY' : 'CLASSIC',
    queueType: g.queueType,
  }
}
