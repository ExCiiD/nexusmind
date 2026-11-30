import { getPrisma } from './database'
import { ensureGameTiers, gamePairOf } from './mistakeTiers'
import { gameMoments, type GameMomentsBlock } from '../../src/lib/microReview/gameMoments'

/**
 * The moments of a game for the refonte v2 (docs/contracts/refonte-v2-data.md § Or): mistakes with their gold, good
 * moments, missed objective opportunities, gold-lead curve, with the recording and the clip second. Computed on this PC
 * from the cached match + timeline (never Riot) and the stored severities; not cached itself (one pure pass, ~10 ms).
 * Null when the game has no current-season timeline.
 */
export async function loadGameMoments(gameId: string): Promise<GameMomentsBlock | null> {
  try {
    const pair = await gamePairOf(gameId)
    if (!pair) return null
    const prisma = getPrisma()
    const [rows, tiers, recording] = await Promise.all([
      prisma.mistake.findMany({ where: { gameId }, include: { tag: { select: { slug: true } } }, orderBy: { gameTimeSec: 'asc' } }),
      ensureGameTiers(gameId),
      prisma.recording.findUnique({ where: { gameId }, select: { id: true, startOffsetSec: true } }),
    ])
    const mistakes = rows.map((r) => {
      const t = tiers.get(r.id)
      return {
        key: r.id, tagSlug: r.tag.slug, tSec: r.gameTimeSec, autoDetected: r.autoDetected,
        tier: t ? { tier: t.tier, reason: t.tierReason, ...(t.gold != null ? { gold: t.gold } : {}), ...(t.chainId ? { chainId: t.chainId } : {}), ...(t.chainRole ? { chainRole: t.chainRole } : {}), weight: t.weight } : null,
      }
    })
    return gameMoments(pair.match, pair.timeline, pair.pid, mistakes, { recording: recording ?? null })
  } catch (err) {
    console.warn('[moments] failed for', gameId, (err as Error)?.message ?? err)
    return null
  }
}
