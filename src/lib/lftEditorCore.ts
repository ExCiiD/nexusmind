/**
 * Lot 22 (DECISIONS 03/12): the looking-for-team editor, pure parts. What a
 * player card says about the rank (current or peak, LP from Master up, the
 * stats line), the minimum rank of a searched seat, the free-text strengths,
 * and where an anchored pop-up goes.
 */
import { APEX_TIERS, DIVISIONS, gamesOf, rankWinRate, TIERS, type Division, type PlayerPeaks, type PlayerRanks, type QueueRank, type Tier } from './rankCore'

// ── Rank on a card ─────────────────────────────────────────────────────────

export type LftRankMode = 'current' | 'peak' | 'hidden'

/** What a card shows of the rank. The common setting (« Rangs ▾ ») applies to
 *  every card except the ones set apart in their own pop-up. */
export interface LftRankSetting {
  mode: LftRankMode
  /** The stats line at all. */
  stats: boolean
  lp: boolean
  winRate: boolean
  games: boolean
}

/**
 * 05/12 (user: « ça doit compter pour tout le monde dans l'annonce LFT multi search, pas uniquement la carte
 * sélectionnée, car il n'y a aucun intérêt à mettre des stats que pour certains joueurs »): a card set apart keeps its
 * own rank mode (current, peak, hidden), but the stats line (shown or not, LP, winrate, games) is always the common one.
 */
export function cardRankSetting(own: LftRankSetting | null | undefined, common: LftRankSetting): LftRankSetting {
  if (!own) return common
  return { ...own, stats: common.stats, lp: common.lp, winRate: common.winRate, games: common.games }
}

export const DEFAULT_RANK_SETTING: LftRankSetting = { mode: 'current', stats: true, lp: true, winRate: true, games: true }

export type LftQueue = 'auto' | 'solo' | 'flex'

const RANK_MODES: readonly LftRankMode[] = ['current', 'peak', 'hidden']

export function sanitizeRankSetting(raw: unknown, fallback: LftRankSetting = DEFAULT_RANK_SETTING): LftRankSetting {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof LftRankSetting, unknown>>
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
  return {
    mode: RANK_MODES.includes(r.mode as LftRankMode) ? (r.mode as LftRankMode) : fallback.mode,
    stats: bool(r.stats, fallback.stats),
    lp: bool(r.lp, fallback.lp),
    winRate: bool(r.winRate, fallback.winRate),
    games: bool(r.games, fallback.games),
  }
}

/**
 * The rank a card shows: the queue asked (« auto »: Solo/Duo, else Flex),
 * current or peak. A peak asked but unknown for this player (no reading this
 * season) falls back to the current rank, marked as such: the common setting
 * can ask for peaks the app doesn't have for everyone.
 */
export function pickShownRank(
  ranks: PlayerRanks | null,
  peaks: PlayerPeaks | null,
  setting: Pick<LftRankSetting, 'mode'>,
  queue: LftQueue = 'auto',
): { rank: QueueRank | null; peak: boolean; since: number | null; season: boolean } {
  if (setting.mode === 'hidden') return { rank: null, peak: false, since: null, season: false }
  const q = queue === 'auto' ? (ranks?.solo || peaks?.solo ? 'solo' : 'flex') : queue
  const current = ranks?.[q] ?? (queue === 'auto' ? ranks?.flex ?? null : null)
  if (setting.mode === 'peak') {
    const p = peaks?.[q] ?? null
    if (p) {
      const { since, season, ...rank } = p
      // 05/12: a client season peak (no LP) has no « since »: it is the whole season's.
      return { rank, peak: true, since: season ? null : since, season: !!season }
    }
  }
  return { rank: current, peak: false, since: null, season: false }
}

export interface LftRankLine {
  /** "Diamant IV"; from Master up the LP come with it: "Maître · 247 LP". */
  title: string
  /** The LP are in the title (Master and up): the stats line leaves them out. */
  lpInTitle: boolean
  /** The stats asked and known, in this order; null when the line is hidden or empty. */
  stats: { lp: number | null; winRate: number | null; games: number | null } | null
}

/**
 * The rank line of a card. Master, Grandmaster and Challenger have no
 * division: their LP belong to the rank and stay even with the stats hidden,
 * and the stats line then has no LP of its own. Below Master nothing changes.
 */
export function lftRankLine(rank: QueueRank, setting: Pick<LftRankSetting, 'stats' | 'lp' | 'winRate' | 'games'>, tierName: (tier: Tier) => string): LftRankLine {
  // 05/12: a client season peak has no LP: an apex title without LP, and no LP, win rate or games line.
  const apex = APEX_TIERS.has(rank.tier) && !rank.lpUnknown
  const name = tierName(rank.tier)
  const head = rank.division ? `${name} ${rank.division}` : name
  const title = apex ? `${head} · ${rank.lp} LP` : head
  if (!setting.stats) return { title, lpInTitle: apex, stats: null }
  const games = gamesOf(rank)
  const stats = {
    lp: setting.lp && !apex && !rank.lpUnknown ? rank.lp : null,
    winRate: setting.winRate ? rankWinRate(rank) : null,
    games: setting.games && games > 0 ? games : null,
  }
  const empty = stats.lp === null && stats.winRate === null && stats.games === null
  return { title, lpInTitle: apex, stats: empty ? null : stats }
}

// ── Minimum rank of a searched seat ────────────────────────────────────────

export interface LftMinRank {
  tier: Tier
  /** Null from Master up. */
  division: Division | null
}

export function sanitizeMinRank(raw: unknown): LftMinRank | null {
  const r = (raw && typeof raw === 'object' ? raw : null) as { tier?: unknown; division?: unknown } | null
  if (!r || !(TIERS as readonly unknown[]).includes(r.tier)) return null
  const tier = r.tier as Tier
  if (APEX_TIERS.has(tier)) return { tier, division: null }
  return { tier, division: (DIVISIONS as readonly unknown[]).includes(r.division) ? (r.division as Division) : 'IV' }
}

/** « Diamant IV+ », « Maître+ ». */
export function minRankLabel(min: LftMinRank, tierName: (tier: Tier) => string): string {
  const name = tierName(min.tier)
  return min.division && !APEX_TIERS.has(min.tier) ? `${name} ${min.division}+` : `${name}+`
}

// ── Free-text strengths ────────────────────────────────────────────────────

/** A strength written by hand, at most this long. */
export const FREE_TRAIT_MAX = 40

/** A tag list of fundamentals (their ids) and hand-written labels: spaces
 *  collapsed, duplicates (case-insensitive) and empty ones dropped, `max` kept. */
export function cleanFreeTraits(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const v of raw) {
    if (typeof v !== 'string') continue
    const s = v.replace(/\s+/g, ' ').trim().slice(0, FREE_TRAIT_MAX)
    if (!s || out.some((x) => x.toLocaleLowerCase() === s.toLocaleLowerCase())) continue
    out.push(s)
    if (out.length >= max) break
  }
  return out
}

/** Adds a strength (a fundamental's id or a written label) unless full or already there. */
export function addFreeTrait(list: readonly string[], value: string, max: number): string[] {
  return cleanFreeTraits([...list, value], max)
}

// ── Anchored pop-up ────────────────────────────────────────────────────────

export interface Box { x: number; y: number; w: number; h: number }

/**
 * Where a pop-up of `size` goes next to the zone `anchor`, inside `view`:
 * on the right, else on the left, else below, else above; always kept
 * `margin` px inside the window.
 */
export function placePopup(anchor: Box, size: { w: number; h: number }, view: { w: number; h: number }, gap = 10, margin = 8): { x: number; y: number } {
  const clampX = (x: number) => Math.max(margin, Math.min(view.w - size.w - margin, x))
  const clampY = (y: number) => Math.max(margin, Math.min(view.h - size.h - margin, y))
  const right = anchor.x + anchor.w + gap
  if (right + size.w <= view.w - margin) return { x: right, y: clampY(anchor.y) }
  const left = anchor.x - gap - size.w
  if (left >= margin) return { x: left, y: clampY(anchor.y) }
  const below = anchor.y + anchor.h + gap
  if (below + size.h <= view.h - margin) return { x: clampX(anchor.x), y: below }
  return { x: clampX(anchor.x), y: clampY(anchor.y - gap - size.h) }
}

/** « il y a 4 min »: minutes since a reading, null when unknown. */
export function minutesAgo(at: number | null | undefined, now = Date.now()): number | null {
  if (!at || !Number.isFinite(at)) return null
  return Math.max(0, Math.round((now - at) / 60_000))
}
