import { championPlaysRole, getChampionRoles, ROLES, type Role } from './championRoles'

/**
 * Light scout (user decision 12/12/2026, docs/DECISIONS.md: « scouting léger par défaut, laisse une option "full
 * scouting" et donne le temps estimée »).
 *
 * A champion pool read from champion-mastery-v4 alone (ONE request per player, plus the account and the rank), while
 * the Riot key is a Personal one: a full scout reads the whole season game by game, hundreds of requests per player.
 * Pure: the engine (scoutEngine.ts, `light`) and the screens call it; tested in tests/lightScoutCore.test.ts.
 *
 * What masteries tell, per champion:
 *  - `lastPlayTime`: recency (this week, this month, this season, before);
 *  - `championSeasonMilestone` + `milestoneGrades`: how much the champion was played THIS season (milestones reset
 *    every season; each graded game adds a grade towards the next one);
 *  - `championPoints`: long experience (every season added up).
 * What they cannot tell: win rate, KDA, games per role. Those stay empty (never 0 % or a fake KDA): the full scout
 * gives them.
 */

/** One champion-mastery-v4 entry, champion id already turned into its Data Dragon key. Every field but the key and the
 *  points may be missing (older answers, a proxy cache from before the milestones). */
export interface LightMastery {
  championKey: string
  championPoints: number
  championLevel?: number
  /** ms epoch. */
  lastPlayTime?: number
  championSeasonMilestone?: number
  milestoneGrades?: string[]
}

export type Recency = 'week' | 'month' | 'season' | 'older' | 'unknown'
export type LightTier = 'main' | 'comfort' | 'flex' | 'learning'

export interface LightPoolEntry {
  championKey: string
  /** The member's role when the champion plays it, else the champion's first role. */
  role: string
  masteryPoints: number
  lastPlayTime: number | null
  recency: Recency
  /** Milestones reached this season. */
  seasonMilestone: number
  /** Graded games towards the next milestone. */
  seasonGrades: number
  /** How much the champion was played this season, in « graded games » (milestones count 4). */
  seasonActivity: number
  tier: LightTier
  score: number
}

export const LIGHT_SCOUT = {
  WEEK_MS: 7 * 86_400_000,
  MONTH_MS: 30 * 86_400_000,
  /** Graded games one milestone stands for in the activity measure (Riot asks a few graded games per milestone). */
  GRADES_PER_MILESTONE: 4,
  /** A main: played this month, and at least this much season activity (or 2 milestones). */
  MAIN_MIN_ACTIVITY: 8,
  MAX_MAINS: 3,
  /** Comfort: played this season with this much activity, or a lot of experience. */
  COMFORT_MIN_ACTIVITY: 3,
  COMFORT_MIN_POINTS: 100_000,
  /** Learning: played this season, little experience and little activity. */
  LEARNING_MAX_POINTS: 20_000,
  /** Champions not played this season are kept only with this much experience (an old one-trick), at most this many. */
  OLD_MIN_POINTS: 300_000,
  MAX_OLD: 2,
  /** Entries kept per member. */
  MAX_ENTRIES: 12,
  /** Probable role: the top role must weigh this share of the season pool, and at least this many champions. */
  ROLE_MIN_SHARE: 0.55,
  ROLE_MIN_CHAMPIONS: 3,
} as const

/** January 1st (UTC) of the current year: the League season start the rest of the app uses (lobbyFormCore). */
export function seasonStartOf(now: number): number {
  return Date.UTC(new Date(now).getUTCFullYear(), 0, 1)
}

export function recencyOf(lastPlayTime: number | null | undefined, now: number, seasonStart: number = seasonStartOf(now)): Recency {
  if (lastPlayTime == null || !Number.isFinite(lastPlayTime) || lastPlayTime <= 0) return 'unknown'
  const age = now - lastPlayTime
  if (age <= LIGHT_SCOUT.WEEK_MS) return 'week'
  if (age <= LIGHT_SCOUT.MONTH_MS) return 'month'
  if (lastPlayTime >= seasonStart) return 'season'
  return 'older'
}

/** Graded games this season: milestones x 4 + grades towards the next one. */
export function seasonActivityOf(m: Pick<LightMastery, 'championSeasonMilestone' | 'milestoneGrades'>): number {
  const milestones = Math.max(0, Math.floor(Number(m.championSeasonMilestone) || 0))
  const grades = Array.isArray(m.milestoneGrades) ? m.milestoneGrades.length : 0
  return milestones * LIGHT_SCOUT.GRADES_PER_MILESTONE + grades
}

const RECENCY_WEIGHT: Record<Recency, number> = { week: 3, month: 2, season: 1, older: 0, unknown: 0 }

/** Played this season: a recent game, or season activity (the milestones are reset every season). */
function inSeason(recency: Recency, activity: number): boolean {
  return recency === 'week' || recency === 'month' || recency === 'season' || activity > 0
}

/** Order of the pool: season activity first, then recency, then experience (log scale, it must not drown the rest). */
export function lightScore(activity: number, recency: Recency, points: number): number {
  return activity * 2 + RECENCY_WEIGHT[recency] * 3 + Math.log10(1 + Math.max(0, points))
}

function tierOf(e: { recency: Recency; seasonActivity: number; seasonMilestone: number; masteryPoints: number }, mainsSoFar: number): LightTier {
  const season = inSeason(e.recency, e.seasonActivity)
  if (!season) return 'flex' // an old one-trick kept for its experience: a pick to respect, not a main
  const recent = e.recency === 'week' || e.recency === 'month'
  if (recent && mainsSoFar < LIGHT_SCOUT.MAX_MAINS && (e.seasonActivity >= LIGHT_SCOUT.MAIN_MIN_ACTIVITY || e.seasonMilestone >= 2)) return 'main'
  if (e.seasonActivity >= LIGHT_SCOUT.COMFORT_MIN_ACTIVITY || e.masteryPoints >= LIGHT_SCOUT.COMFORT_MIN_POINTS) return 'comfort'
  if (e.masteryPoints < LIGHT_SCOUT.LEARNING_MAX_POINTS) return 'learning'
  return 'flex'
}

/**
 * The season pool of one player from their masteries: champions played this season (plus at most two old ones with a
 * lot of experience), ranked by season activity, recency and points, tiered, in the member's role when the champion
 * plays it. Unknown champions (no role known) are kept in the member's role.
 */
export function lightPool(
  masteries: readonly LightMastery[],
  opts: { role: string; now: number; seasonStart?: number; max?: number },
): LightPoolEntry[] {
  const seasonStart = opts.seasonStart ?? seasonStartOf(opts.now)
  const memberRole = (opts.role || 'MID').toUpperCase() as Role
  const seen = new Set<string>()
  const rows = masteries.flatMap((m) => {
    if (!m.championKey || seen.has(m.championKey)) return []
    seen.add(m.championKey)
    const recency = recencyOf(m.lastPlayTime, opts.now, seasonStart)
    const seasonActivity = seasonActivityOf(m)
    const masteryPoints = Math.max(0, Math.round(Number(m.championPoints) || 0))
    const roles = getChampionRoles(m.championKey)
    const role = roles.length === 0 || championPlaysRole(m.championKey, memberRole) ? memberRole : roles[0]
    return [{
      championKey: m.championKey, role, masteryPoints,
      lastPlayTime: m.lastPlayTime != null && m.lastPlayTime > 0 ? m.lastPlayTime : null,
      recency, seasonActivity,
      seasonMilestone: Math.max(0, Math.floor(Number(m.championSeasonMilestone) || 0)),
      seasonGrades: Array.isArray(m.milestoneGrades) ? m.milestoneGrades.length : 0,
      score: lightScore(seasonActivity, recency, masteryPoints),
    }]
  })
  const season = rows.filter((r) => inSeason(r.recency, r.seasonActivity)).sort((a, b) => b.score - a.score || b.masteryPoints - a.masteryPoints)
  const old = rows
    .filter((r) => !inSeason(r.recency, r.seasonActivity) && r.masteryPoints >= LIGHT_SCOUT.OLD_MIN_POINTS)
    .sort((a, b) => b.masteryPoints - a.masteryPoints)
    .slice(0, LIGHT_SCOUT.MAX_OLD)
  const max = opts.max ?? LIGHT_SCOUT.MAX_ENTRIES
  const kept = [...season.slice(0, Math.max(0, max - old.length)), ...old]
  let mains = 0
  return kept.map((r) => {
    const tier = tierOf(r, mains)
    if (tier === 'main') mains++
    return { ...r, tier }
  })
}

/**
 * The role a player probably plays, from the champions of their season pool (each champion counts for its roles,
 * weighted by its score and split between them). null when no role clearly stands out: better nothing than a guess.
 */
export function probableRole(entries: readonly LightPoolEntry[]): Role | null {
  const season = entries.filter((e) => inSeason(e.recency, e.seasonActivity))
  if (season.length < LIGHT_SCOUT.ROLE_MIN_CHAMPIONS) return null
  const weight = new Map<Role, number>()
  let total = 0
  for (const e of season) {
    const roles = getChampionRoles(e.championKey)
    if (roles.length === 0) continue
    const w = Math.max(0.1, e.score) / roles.length
    for (const r of roles) weight.set(r, (weight.get(r) ?? 0) + w)
    total += Math.max(0.1, e.score)
  }
  if (total <= 0) return null
  let best: Role | null = null
  let bestW = 0
  for (const r of ROLES) {
    const w = weight.get(r) ?? 0
    if (w > bestW) { best = r; bestW = w }
  }
  return best && bestW / total >= LIGHT_SCOUT.ROLE_MIN_SHARE ? best : null
}

/** Order of a light-only pool on screen: tier, then recency, then experience. */
const TIER_ORDER: Record<string, number> = { main: 0, comfort: 1, flex: 2, learning: 3, new: 1 }
export function compareLightEntries(
  a: { tier?: string | null; lastPlayedAt?: number | null; masteryPoints?: number | null },
  b: { tier?: string | null; lastPlayedAt?: number | null; masteryPoints?: number | null },
): number {
  return (TIER_ORDER[a.tier ?? ''] ?? 4) - (TIER_ORDER[b.tier ?? ''] ?? 4)
    || (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0)
    || (b.masteryPoints ?? 0) - (a.masteryPoints ?? 0)
}

/**
 * A stored pool is a light one when no entry carries games (playRate > 0) while some carry mastery points: what a
 * light scout writes. Manual entries (playRate null, no points) do not count either way.
 */
export function isLightPool(entries: ReadonlyArray<{ playRate?: number | null; masteryPoints?: number | null }>): boolean {
  let mastery = false
  for (const e of entries) {
    if ((e.playRate ?? 0) > 0) return false
    if (e.playRate != null && (e.masteryPoints ?? 0) > 0) mastery = true
  }
  return mastery
}
