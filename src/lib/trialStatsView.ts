/**
 * The trial file's player stats (« Équipe » tab, design v2/35-fiche-essai-stats.png, DIRECTION « Lot 10 », DECISIONS
 * 30/11), from trialsTeamStats (trialTeamStatsCore.ts). Pure: which figures, how a gap to the comparison base is read
 * and coloured, the per-game curve, the scatter's scale. The view is src/components/Trials/TrialStatsView.tsx.
 *
 * Gaps (Tufte gap bars): to the base (the role's starter over the same window, else the role's roster players over
 * 30 days, else none):
 *  - a share (WR, KP, % Dmg, % Gold, % Tank) in POINTS, the bar scaled to ± 10 points, « about equal » within 1 point;
 *  - a volume in % of the base, the bar scaled to ± 30 %, « about equal » within 3 %;
 *  - deaths: fewer is better (the colour flips, the bar still goes the way the value went).
 * Under MIN_GAMES games: no gap, no curve (one bad game would make the whole figure).
 */
import type { SynergyPlayerStats } from './synergyStats'

export const MIN_GAMES = 5

export type FigureKind = 'share' | 'volume'
export type FigureFormat = 'int' | 'dec1' | 'dec2' | 'pct'

export interface FigureDef {
  /** i18n key under tryouts.stats.fig. */
  key: string
  kind: FigureKind
  format: FigureFormat
  /** `minutes`: the average game length of the row (trialsTeamStats' durationSec / avgDurationSec), for per-minute figures. */
  get: (s: SynergyPlayerStats, minutes?: number | null) => number | null
  /** Fewer is better (deaths). */
  lowerBetter?: boolean
  /** Shown without a gap (the number of games). */
  noGap?: boolean
}

/** Seconds (trialsTeamStats' durationSec / avgDurationSec) → minutes; null without a length. */
export function minutesOf(durationSec: number | null | undefined): number | null {
  return durationSec != null && Number.isFinite(durationSec) && durationSec > 0 ? durationSec / 60 : null
}
const perMin = (v: number, minutes: number | null | undefined) => (minutes ? v / minutes : null)

const FIGURE_DEFS = {
  games: { key: 'games', kind: 'volume', format: 'int', get: (s) => s.gamesPlayed, noGap: true },
  wr: { key: 'wr', kind: 'share', format: 'pct', get: (s) => s.winRate },
  kda: { key: 'kda', kind: 'volume', format: 'dec1', get: (s) => s.averages.kda },
  deaths: { key: 'deaths', kind: 'volume', format: 'dec1', get: (s) => s.averages.deaths, lowerBetter: true },
  dmgMin: { key: 'dmgMin', kind: 'volume', format: 'int', get: (s) => s.averages.damagePerMin },
  dmg: { key: 'dmg', kind: 'volume', format: 'int', get: (s) => s.averages.damage },
  tankMin: { key: 'tankMin', kind: 'volume', format: 'int', get: (s, m) => perMin(s.averages.damageTaken, m) },
  tankPct: { key: 'tankPct', kind: 'share', format: 'pct', get: (s) => s.shares.damageTakenPct },
  csMin: { key: 'csMin', kind: 'volume', format: 'dec1', get: (s) => s.averages.csPerMin },
  goldMin: { key: 'goldMin', kind: 'volume', format: 'int', get: (s) => s.averages.goldPerMin },
  xpMin: { key: 'xpMin', kind: 'volume', format: 'int', get: (s) => s.averages.xpPerMin },
  cs: { key: 'cs', kind: 'volume', format: 'int', get: (s) => s.averages.cs },
  kp: { key: 'kp', kind: 'share', format: 'pct', get: (s) => s.shares.kpPct },
  dmgPct: { key: 'dmgPct', kind: 'share', format: 'pct', get: (s) => s.shares.damagePct },
  goldPct: { key: 'goldPct', kind: 'share', format: 'pct', get: (s) => s.shares.goldPct },
  eff: { key: 'eff', kind: 'volume', format: 'dec2', get: (s) => s.averages.damagePerGold },
  vsMin: { key: 'vsMin', kind: 'volume', format: 'dec2', get: (s, m) => perMin(s.averages.visionScore, m) },
  wards: { key: 'wards', kind: 'volume', format: 'int', get: (s) => s.averages.wardsPlaced },
  wardsKilled: { key: 'wardsKilled', kind: 'volume', format: 'int', get: (s) => s.averages.wardsKilled },
  pinks: { key: 'pinks', kind: 'volume', format: 'dec1', get: (s) => s.averages.controlWards },
} satisfies Record<string, FigureDef>

export type FigureId = keyof typeof FIGURE_DEFS
export const FIGURES: Record<FigureId, FigureDef> = FIGURE_DEFS

/** The five families, two columns in the view: left Bilan, Économie, Vision; right Combat, Impact (+ the scatter). */
export const FAMILIES: ReadonlyArray<{ key: 'record' | 'combat' | 'economy' | 'impact' | 'vision'; figures: readonly FigureId[] }> = [
  { key: 'record', figures: ['games', 'wr', 'kda', 'deaths'] },
  { key: 'combat', figures: ['dmgMin', 'dmg', 'tankMin', 'tankPct'] },
  { key: 'economy', figures: ['csMin', 'goldMin', 'xpMin', 'cs'] },
  { key: 'impact', figures: ['kp', 'dmgPct', 'goldPct', 'eff'] },
  { key: 'vision', figures: ['vsMin', 'wards', 'wardsKilled', 'pinks'] },
]

/** The band: WR, KDA, KP, Dmg/min, VS/min. */
export const BAND: readonly FigureId[] = ['wr', 'kda', 'kp', 'dmgMin', 'vsMin']

export type GapTone = 'better' | 'worse' | 'even'

export interface Gap {
  /** Points for a share, a fraction of the base (0.12 = + 12 %) for a volume. */
  delta: number
  unit: 'pts' | 'pct'
  tone: GapTone
  /** -1 … 1: the bar's length and side on its scale (± 10 points, ± 30 %), clamped. */
  bar: number
}

export const SHARE_SCALE = 10
export const VOLUME_SCALE = 0.3
const SHARE_EVEN = 1
const VOLUME_EVEN = 0.03

/** The gap of a value to its base; null when either is missing (or a volume base of 0). */
export function gapOf(def: FigureDef, value: number | null, base: number | null): Gap | null {
  if (def.noGap || value == null || base == null || !Number.isFinite(value) || !Number.isFinite(base)) return null
  let delta: number
  let bar: number
  let even: boolean
  if (def.kind === 'share') {
    delta = value - base
    bar = delta / SHARE_SCALE
    even = Math.abs(delta) <= SHARE_EVEN
  } else {
    if (base === 0) return null
    delta = (value - base) / base
    bar = delta / VOLUME_SCALE
    even = Math.abs(delta) <= VOLUME_EVEN
  }
  const up = def.lowerBetter ? delta < 0 : delta > 0
  return { delta, unit: def.kind === 'share' ? 'pts' : 'pct', tone: even ? 'even' : up ? 'better' : 'worse', bar: Math.max(-1, Math.min(1, bar)) }
}

/** The curve's metrics: Dmg/min by default, KDA, CS/min, VS/min. */
export const CURVE_METRICS: readonly FigureId[] = ['dmgMin', 'kda', 'csMin', 'vsMin']

export interface CurvePoint { i: number; value: number; win: boolean }

/** One point per game with a value, in date order (the rows arrive sorted). */
export function curvePoints(rows: ReadonlyArray<{ win: boolean; durationSec?: number | null; values: SynergyPlayerStats }>, metric: FigureId): CurvePoint[] {
  const out: CurvePoint[] = []
  rows.forEach((r, i) => {
    const v = FIGURES[metric].get(r.values, minutesOf(r.durationSec))
    if (v != null && Number.isFinite(v)) out.push({ i, value: v, win: r.win })
  })
  return out
}

/** The scatter's shared scale for % Gold (x) and % Dmg (y): one domain for both, so the diagonal is « gold = dégâts ». */
export function scatterDomain(points: ReadonlyArray<{ x: number | null; y: number | null }>): [number, number] {
  const vals = points.flatMap((p) => [p.x, p.y]).filter((v): v is number => v != null && Number.isFinite(v))
  if (vals.length === 0) return [10, 30]
  const lo = Math.floor((Math.min(...vals) - 3) / 5) * 5
  const hi = Math.ceil((Math.max(...vals) + 3) / 5) * 5
  return [Math.max(0, lo), Math.min(100, Math.max(hi, lo + 10))]
}

/** Above, on or under the diagonal: more damage than gold taken, about as much, or less. */
export function diagonalSide(goldPct: number, damagePct: number): 'above' | 'on' | 'under' {
  const d = damagePct - goldPct
  return Math.abs(d) <= 1 ? 'on' : d > 0 ? 'above' : 'under'
}
