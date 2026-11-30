import { getPrisma } from './database'
import { readMatch, readTimeline } from './matchStore'
import { seasonOf } from '../../src/lib/microReview/gameClock'
import { timelineFigures, type TimelineFigures } from '../../src/lib/microReview/timelineFigures'
import { ENGINE_FIGURES_WINDOW, buildEngineFigures, type EngineFigures, type FigureGame } from '../../src/lib/engineFiguresCore'
import { currentReference } from '../../src/lib/rankReference'

/**
 * « Moteur nuit » (30/11, docs/contracts/refonte-v2-data.md § Moteur nuit): the timeline figures of the player's last
 * games, from the LOCAL cache only (the games imported in Ascend; never Riot, never the proxy). A game whose timeline is
 * not cached is skipped and counted in `withoutTimeline`. Each game's figures are kept in memory.
 */
export interface EngineFiguresQuery { queue?: 'soloq' | 'flex' | 'both'; role?: string | null; window?: number }

const QUEUES = { soloq: [420], flex: [440], both: [420, 440] } as const
const memo = new Map<string, FigureGame | null>()
const MEMO_MAX = 2000
const SCAN_MAX = 200

export async function engineFiguresGet(query: EngineFiguresQuery = {}): Promise<EngineFigures> {
  const prisma = getPrisma()
  const window = Math.max(5, Math.min(50, Math.round(query.window ?? ENGINE_FIGURES_WINDOW)))
  const queues: readonly number[] = QUEUES[query.queue ?? 'both']
  const user = await prisma.user.findFirst({ where: { isActive: true } })
  const accounts = user ? await prisma.account.findMany({ where: { userId: user.id } }) : []
  const puuids = new Set([user?.puuid, ...accounts.map((a) => a.puuid)].filter((p): p is string => !!p))
  const seasonStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1))
  const rows = await prisma.game.findMany({ where: { gameEndAt: { gte: seasonStart } }, orderBy: { gameEndAt: 'desc' }, take: SCAN_MAX, select: { matchId: true } })
  const games: FigureGame[] = []
  let withoutTimeline = 0
  for (const { matchId } of rows) {
    if (games.length >= window || !matchId) break
    let g = memo.get(matchId)
    if (g === undefined) {
      g = await gameOf(matchId, puuids)
      if (g !== undefined) { memo.set(matchId, g); if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value as string) }
    }
    if (g === undefined) { withoutTimeline++; continue }
    if (!g || !queues.includes(g.queueId) || (query.role && g.role !== query.role)) continue
    games.push(g)
  }
  return buildEngineFigures(games, currentReference(), { role: query.role ?? null, withoutTimeline })
}

/** null = not a figure game (other season, not the player's); undefined = no cached timeline (retried next time). */
async function gameOf(matchId: string, puuids: Set<string>): Promise<FigureGame | null | undefined> {
  const prisma = getPrisma()
  try {
    const match = await readMatch(prisma, matchId)
    if (!match || seasonOf(match) !== 'current') return null
    const p = match.info?.participants?.find((x: any) => puuids.has(x?.puuid))
    if (!p) return null
    const timeline = await readTimeline(prisma, matchId)
    if (!timeline) return undefined
    const figures: TimelineFigures | null = timelineFigures(match, timeline, p.participantId)
    if (!figures) return null
    return { matchId, playedAt: Number(match.info.gameEndTimestamp ?? 0), win: !!p.win, role: p.teamPosition || null, queueId: Number(match.info.queueId), figures }
  } catch (err) {
    console.warn('[engine-figures] failed for', matchId, (err as Error)?.message ?? err)
    return null
  }
}
