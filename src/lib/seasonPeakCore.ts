/**
 * 05/12/2026 · The season peak read in the League client (DECISIONS 05/12, LFT announcement). Pure, no I/O.
 *
 * The client's /lol-ranked/v1/ranked-stats/<puuid> gives, per queue, the highest tier and division of the season
 * (highestTier, highestDivision): no LP. Ascend keeps only that, per queue (Solo/Duo, Flex), for the current season
 * (the UTC year, like seasonStartMs), on this PC (a UserPreference) and shared with the player's groups (only tier
 * and division; the server takes the player's verified puuid, never one from the app).
 *
 * The LFT « Peak » shows the higher of: this season peak (« Peak X · saison », no LP) and the peak of the rank readings
 * Ascend stored (with LP, « Peak connu depuis le JJ/MM »). On the same tier and division the readings win: they
 * carry the LP.
 */
import { z } from 'zod'
import { APEX_TIERS, DIVISIONS, TIERS, type Division, type PeakRank, type PlayerPeaks, type RankedQueue, type Tier } from './rankCore'

export interface SeasonQueuePeak {
  tier: Tier
  /** Null from Master up. */
  division: Division | null
}

export interface SeasonPeaks {
  solo: SeasonQueuePeak | null
  flex: SeasonQueuePeak | null
}

export interface StoredSeasonPeak extends SeasonPeaks {
  /** The UTC year of the season. */
  season: number
  /** Last time the client was read, ms. */
  readAt: number
}

/** The UserPreference key of the player's own season peak. */
export const SEASON_PEAK_KEY = 'seasonPeakLcu'

/** The season of a moment: its UTC year (the season starts on January 1 UTC, seasonStartMs). */
export function seasonOf(now: number = Date.now()): number {
  return new Date(now).getUTCFullYear()
}

/** Riot's LCU queue names. */
const LCU_QUEUES: Record<RankedQueue, string> = { solo: 'RANKED_SOLO_5x5', flex: 'RANKED_FLEX_SR' }

const lcuQueueEntry = z.object({
  highestTier: z.string().max(20).optional().nullable(),
  highestDivision: z.string().max(4).optional().nullable(),
}).passthrough()

/** The parts of ranked-stats Ascend reads; anything else of the answer is ignored, never kept. */
export const lcuRankedStatsSchema = z.object({
  queueMap: z.object({
    RANKED_SOLO_5x5: lcuQueueEntry.optional().nullable(),
    RANKED_FLEX_SR: lcuQueueEntry.optional().nullable(),
  }).passthrough(),
}).passthrough()

/** A tier and division as they come (« GOLD » « II », « MASTER » « NA », « NONE » « NA »…), or null when not a rank. */
export function toQueuePeak(tier: unknown, division: unknown): SeasonQueuePeak | null {
  if (typeof tier !== 'string' || !(TIERS as readonly string[]).includes(tier)) return null
  if (APEX_TIERS.has(tier as Tier)) return { tier: tier as Tier, division: null }
  if (typeof division !== 'string' || !(DIVISIONS as readonly string[]).includes(division)) return null
  return { tier: tier as Tier, division: division as Division }
}

/** The season peaks of a ranked-stats answer; null when the answer is not one. */
export function parseLcuRankedStats(raw: unknown): SeasonPeaks | null {
  const r = lcuRankedStatsSchema.safeParse(raw)
  if (!r.success) return null
  const q = r.data.queueMap
  const of = (queue: RankedQueue) => {
    const e = q[LCU_QUEUES[queue] as 'RANKED_SOLO_5x5' | 'RANKED_FLEX_SR']
    return e ? toQueuePeak(e.highestTier, e.highestDivision) : null
  }
  return { solo: of('solo'), flex: of('flex') }
}

/** Tier and division only, comparable: higher is better. */
export function queuePeakScore(p: { tier: Tier; division: Division | null }): number {
  const div = p.division ? DIVISIONS.indexOf(p.division) : DIVISIONS.length - 1
  return TIERS.indexOf(p.tier) * DIVISIONS.length + Math.max(0, div)
}

const higher = (a: SeasonQueuePeak | null, b: SeasonQueuePeak | null): SeasonQueuePeak | null =>
  !a ? b : !b ? a : queuePeakScore(b) > queuePeakScore(a) ? b : a

/**
 * The stored peak after a new reading: the higher of the two per queue in the same season (a peak never goes down
 * within a season); a new season starts from the reading alone.
 */
export function mergeStoredSeasonPeak(prev: StoredSeasonPeak | null, read: SeasonPeaks, now: number): StoredSeasonPeak {
  const season = seasonOf(now)
  const base = prev && prev.season === season ? prev : null
  return { season, solo: higher(base?.solo ?? null, read.solo), flex: higher(base?.flex ?? null, read.flex), readAt: now }
}

const storedSchema = z.object({
  season: z.number().int().min(2000).max(3000),
  readAt: z.number().finite(),
  solo: z.object({ tier: z.string(), division: z.string().nullable() }).nullable(),
  flex: z.object({ tier: z.string(), division: z.string().nullable() }).nullable(),
})

/** The stored peak (UserPreference value), null when absent, broken or of another season. */
export function parseStoredSeasonPeak(raw: string | null | undefined, now: number = Date.now()): StoredSeasonPeak | null {
  if (!raw) return null
  let json: unknown
  try { json = JSON.parse(raw) } catch { return null }
  const r = storedSchema.safeParse(json)
  if (!r.success || r.data.season !== seasonOf(now)) return null
  const q = (v: { tier: string; division: string | null } | null) => (v ? toQueuePeak(v.tier, v.division ?? 'NA') : null)
  return { season: r.data.season, readAt: r.data.readAt, solo: q(r.data.solo), flex: q(r.data.flex) }
}

/** The rows the group table holds for these players (this season), as season peaks per puuid. */
export function parseSharedSeasonPeaks(rows: unknown, now: number = Date.now()): Record<string, StoredSeasonPeak> {
  const out: Record<string, StoredSeasonPeak> = {}
  if (!Array.isArray(rows)) return out
  const season = seasonOf(now)
  for (const row of rows) {
    const r = row as { puuid?: unknown; season?: unknown; queue?: unknown; tier?: unknown; division?: unknown; read_at?: unknown }
    if (typeof r.puuid !== 'string' || r.season !== season || (r.queue !== 'solo' && r.queue !== 'flex')) continue
    const peak = toQueuePeak(r.tier, r.division ?? 'NA')
    if (!peak) continue
    const at = typeof r.read_at === 'string' ? Date.parse(r.read_at) : NaN
    const cur = out[r.puuid] ?? { season, solo: null, flex: null, readAt: 0 }
    cur[r.queue] = higher(cur[r.queue], peak)
    if (Number.isFinite(at)) cur.readAt = Math.max(cur.readAt, at)
    out[r.puuid] = cur
  }
  return out
}

/**
 * The peak of each queue for the LFT: the higher of the readings' peak (with LP and its « since ») and the season
 * peak of the client (no LP, marked `season`). On the same tier and division the readings win (they have the LP).
 */
export function mergeSeasonPeaks(readings: PlayerPeaks, season: SeasonPeaks | null, readAt: number): PlayerPeaks {
  if (!season) return readings
  const pick = (queue: RankedQueue): PeakRank | null => {
    const r = readings[queue]
    const s = season[queue]
    if (!s) return r
    if (r && queuePeakScore(r) >= queuePeakScore(s)) return r
    return { queue, tier: s.tier, division: s.division, lp: 0, wins: 0, losses: 0, lpUnknown: true, since: readAt, season: true }
  }
  return { solo: pick('solo'), flex: pick('flex') }
}
