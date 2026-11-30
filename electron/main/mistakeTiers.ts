import { createHash } from 'node:crypto'
import { getPrisma } from './database'
import { ensureTierCacheSchema } from './tierCacheSchema'
import { timelineFromRow } from './matchStore'
import { participantIdOf } from './mistakeDetector'
import { seasonOf } from '../../src/lib/microReview/gameClock'
import { TIER_VERSION, computeTiers, type MistakeTier, type TierReason, type TierResult } from '../../src/lib/microReview/mistakeTiers'
import type { WeightReason } from '../../src/lib/microReview/winCondition'

/**
 * Tiers of the Mistake Lab (28/11/2026, docs/moteur/engine-reports/2026-11-28-tiers-erreurs.md), computed on this PC from the
 * match and timeline already cached (never Riot) and kept in a LOCAL table (never synced: it is derived, and each device
 * recomputes it). A game's tiers depend on all its mistakes (chains, "after a fatal"), so they are computed together and
 * recomputed when the game's mistakes change or the rules' version moves.
 */
export interface StoredTier {
  tier: MistakeTier
  tierReason: TierReason | null
  chainId: string | null
  chainRole: 'cause' | 'effect' | null
  /** ×2 while the player was a win condition (phase 3), with the reason the app shows; 1 / null otherwise. */
  weight: 1 | 2
  weightReason: WeightReason | null
  /** Refonte v2 (29/11): what the mistake cost the team in gold (wake cost, rounded); null = unknown or a manual undated one. */
  gold: number | null
}
const NO_TIER = null

/**
 * The table and its later columns (weight, gold): tierCacheSchema.ts, run once at start-up after the migrations and
 * shared by every caller (final review F-1, 30/11/2026: two callers racing used to die on « duplicate column name »).
 */
function ensureTable(): Promise<void> {
  return ensureTierCacheSchema(getPrisma())
}

const sigOf = (rows: Array<{ id: string; tag: { slug: string }; gameTimeSec: number; autoDetected: boolean }>): string =>
  createHash('sha1').update(`v${TIER_VERSION}|` + rows.map((r) => `${r.id}:${r.tag.slug}:${r.gameTimeSec}:${r.autoDetected ? 1 : 0}`).sort().join(',')).digest('hex').slice(0, 20)

/** The tiers of one game's mistakes (mistake id → tier); a mistake missing from the map has an unknown tier (no timeline). */
export async function ensureGameTiers(gameId: string, parsed?: { match: unknown; timeline: unknown } | null): Promise<Map<string, StoredTier>> {
  await ensureTable()
  const prisma = getPrisma()
  const rows = await prisma.mistake.findMany({ where: { gameId }, include: { tag: { select: { slug: true } } } })
  const out = new Map<string, StoredTier>()
  if (!rows.length) return out
  const sig = sigOf(rows)
  const stored = await prisma.$queryRawUnsafe<Array<{ mistakeId: string; sig: string; tier: string; reason: string | null; chainId: string | null; chainRole: string | null; weight: string | null; gold: number | bigint | null }>>(
    'SELECT mistakeId, sig, tier, reason, chainId, chainRole, weight, gold FROM "MistakeTierCache" WHERE gameId = ?', gameId)
  if (stored.length === rows.length && stored.every((s) => s.sig === sig)) {
    for (const s of stored) {
      const w = s.weight ? JSON.parse(s.weight) as { weight: 1 | 2; reason: WeightReason | null } : null
      out.set(s.mistakeId, { tier: s.tier as MistakeTier, tierReason: s.reason ? JSON.parse(s.reason) : null, chainId: s.chainId, chainRole: (s.chainRole as 'cause' | 'effect' | null) ?? null, weight: w?.weight ?? 1, weightReason: w?.reason ?? null, gold: s.gold == null ? null : Number(s.gold) })
    }
    return out
  }
  const computed = await compute(gameId, rows, parsed)
  await prisma.$executeRawUnsafe('DELETE FROM "MistakeTierCache" WHERE gameId = ?', gameId)
  if (!computed) return out
  for (const r of rows) {
    const t = computed.get(r.id)
    if (!t) continue
    const st: StoredTier = { tier: t.tier, tierReason: t.reason, chainId: t.chainId ?? null, chainRole: t.chainRole ?? null, weight: t.weight ?? 1, weightReason: t.weightReason ?? null, gold: t.gold ?? null }
    out.set(r.id, st)
    await prisma.$executeRawUnsafe('INSERT OR REPLACE INTO "MistakeTierCache" (mistakeId, gameId, sig, tier, reason, chainId, chainRole, weight, gold) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      r.id, gameId, sig, st.tier, st.tierReason ? JSON.stringify(st.tierReason) : null, st.chainId, st.chainRole,
      st.weight === 2 ? JSON.stringify({ weight: st.weight, reason: st.weightReason }) : null, st.gold)
  }
  return out
}

async function compute(gameId: string, rows: Array<{ id: string; tag: { slug: string }; gameTimeSec: number; autoDetected: boolean }>, parsed?: { match: unknown; timeline: unknown } | null): Promise<Map<string, TierResult> | null> {
  try {
    const pair = await gamePairOf(gameId, parsed)
    if (!pair) return NO_TIER
    return computeTiers(pair.match, pair.timeline, pair.pid, rows.map((r) => ({ key: r.id, tagSlug: r.tag.slug, tSec: r.gameTimeSec, autoDetected: r.autoDetected })))
  } catch (err) {
    console.warn('[mistake] tiers failed for', gameId, (err as Error)?.message ?? err)
    return NO_TIER
  }
}

/**
 * The cached match + timeline of a game (current season only) and the player's participant id; null when one is missing.
 * Shared by the tiers and the game moments (refonte v2). Never Riot.
 */
export async function gamePairOf(gameId: string, parsed?: { match: unknown; timeline: unknown } | null): Promise<{ match: any; timeline: any; pid: number } | null> {
  const prisma = getPrisma()
  {
    const game = await prisma.game.findUnique({ where: { id: gameId } })
    if (!game?.matchId) return null
    let match: any
    let timeline: unknown
    if (parsed) {
      // The post-game path parsed them already (audit E09: the timeline is parsed once).
      match = typeof parsed.match === 'string' ? JSON.parse(parsed.match) : parsed.match
      timeline = typeof parsed.timeline === 'string' ? JSON.parse(parsed.timeline) : parsed.timeline
    } else {
      const cache = await prisma.matchCache.findUnique({ where: { matchId: game.matchId } })
      // timelineFromRow gives the JSON TEXT: it must be parsed (beta.27/.28 passed the string, every tier came out unknown
      // and the Lab hid the tiers, 29/11/2026).
      const timelineJson = cache ? timelineFromRow(prisma, game.matchId, cache.timelineJson) : null
      if (!cache?.matchJson || !timelineJson) return null
      timeline = JSON.parse(timelineJson)
      match = typeof cache.matchJson === 'string' ? JSON.parse(cache.matchJson) : cache.matchJson
    }
    if (seasonOf(match) !== 'current') return null
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    const accounts = user ? await prisma.account.findMany({ where: { userId: user.id } }) : []
    const puuids = user ? [user.puuid, ...accounts.map((a) => a.puuid)].filter((p) => !!p) : []
    const pid = participantIdOf(match, { puuids, championName: game.champion, win: game.win })
    if (pid == null) return null
    return { match, timeline, pid }
  }
}

/** Tiers for several games at once (the Lab's window). */
export async function ensureTiersForGames(gameIds: string[]): Promise<Map<string, StoredTier>> {
  const all = new Map<string, StoredTier>()
  for (const id of [...new Set(gameIds)]) for (const [k, v] of await ensureGameTiers(id)) all.set(k, v)
  return all
}

/** The fields the Lab reads on an occurrence (`tier` null = unknown, no timeline). */
export const tierFields = (t: StoredTier | undefined) => ({
  tier: t?.tier ?? null, tierReason: t?.tierReason ?? null, chainId: t?.chainId ?? null, chainRole: t?.chainRole ?? null,
  weight: t?.weight ?? 1, weightReason: t?.weightReason ?? null, gold: t?.gold ?? null,
})
