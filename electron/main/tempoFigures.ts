import { getPrisma } from './database'
import { readMatch, readTimeline } from './matchStore'
import { seasonOf } from '../../src/lib/microReview/gameClock'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { minimapPointsOf } from '../../src/lib/microReview/positionTrack'
import { TEMPO_SPEC, tempoOfGame } from '../../src/lib/microReview/tempoCalculator'
import type { TempoFigures, TempoFigureGame } from '../../src/lib/microReview/tempoFigures'

/**
 * Tempo calculator (05/12, docs/moteur/RAPPORT_TEMPO_05-12.md): the tempo of the player's last games of the current
 * season, from the LOCAL cache only (never Riot, never the proxy), with the minimap readings when the recording was
 * read. A game whose timeline is not cached is skipped and counted. Each game's reading is kept in memory.
 */
export interface TempoFiguresQuery { queue?: 'soloq' | 'flex' | 'both'; window?: number }

const QUEUES = { soloq: [420], flex: [440], both: [420, 440] } as const
const memo = new Map<string, TempoFigureGame | null>()
const MEMO_MAX = 1000
const SCAN_MAX = 200

export async function tempoFiguresGet(query: TempoFiguresQuery = {}): Promise<TempoFigures> {
  const prisma = getPrisma()
  const window = Math.max(5, Math.min(50, Math.round(query.window ?? 20)))
  const queues: readonly number[] = QUEUES[query.queue ?? 'both']
  const user = await prisma.user.findFirst({ where: { isActive: true } })
  const accounts = user ? await prisma.account.findMany({ where: { userId: user.id } }) : []
  const puuids = new Set([user?.puuid, ...accounts.map((a) => a.puuid)].filter((p): p is string => !!p))
  const seasonStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1))
  const rows = await prisma.game.findMany({ where: { gameEndAt: { gte: seasonStart } }, orderBy: { gameEndAt: 'desc' }, take: SCAN_MAX, select: { matchId: true } })
  const games: TempoFigureGame[] = []
  let withoutTimeline = 0
  for (const { matchId } of rows) {
    if (games.length >= window || !matchId) break
    // The minimap reading can arrive after a first read: it is part of the key.
    const key = `${matchId}:${TEMPO_SPEC.version}:${minimapPointsOf(matchId) ? 'm' : 't'}`
    let g = memo.get(key)
    if (g === undefined) {
      g = await gameOf(matchId, puuids)
      if (g !== undefined) { memo.set(key, g); if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value as string) }
    }
    if (g === undefined) { withoutTimeline++; continue }
    if (!g || !queues.includes(g.queueId)) continue
    games.push(g)
  }
  // The recording of each game (looked up at each call: one can be added after the first read).
  const recs = games.length ? await prisma.recording.findMany({ where: { game: { matchId: { in: games.map((g) => g.matchId) } } }, select: { id: true, game: { select: { matchId: true } } } }) : []
  const recOf = new Map(recs.map((r) => [r.game?.matchId ?? '', r.id]))
  return { v: TEMPO_SPEC.version, games: games.map((g) => ({ ...g, recordingId: recOf.get(g.matchId) ?? null })), withoutTimeline }
}

/** null = not a tempo game (other season, not the player's); undefined = no cached timeline (retried next time). */
async function gameOf(matchId: string, puuids: Set<string>): Promise<TempoFigureGame | null | undefined> {
  const prisma = getPrisma()
  try {
    const match = await readMatch(prisma, matchId)
    if (!match || seasonOf(match) !== 'current') return null
    const p = match.info?.participants?.find((x: any) => puuids.has(x?.puuid))
    if (!p) return null
    const timeline = await readTimeline(prisma, matchId)
    if (!timeline) return undefined
    const tr = buildLedgerTrack(match, timeline)
    if (!tr) return null
    const tempo = tempoOfGame(tr, p.participantId, { minimap: minimapPointsOf(matchId)?.[p.participantId] ?? null })
    if (!tempo) return null
    return {
      matchId,
      playedAt: Number(match.info.gameEndTimestamp ?? 0),
      win: !!p.win,
      champion: String(p.championName ?? ''),
      role: p.teamPosition || null,
      queueId: Number(match.info.queueId),
      // Per-stretch detail stays out of the IPC payload beyond the longest ones.
      tempo: { ...tempo, activity: { ...tempo.activity, stretches: [...tempo.activity.stretches].sort((a, b) => (b.toSec - b.fromSec) - (a.toSec - a.fromSec)).slice(0, 8) } },
    }
  } catch (err) {
    console.warn('[tempo-figures] failed for', matchId, (err as Error)?.message ?? err)
    return null
  }
}
