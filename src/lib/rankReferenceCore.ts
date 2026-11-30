/**
 * Rank reference of the refonte v2 (docs/moteur/engine-reports/2026-11-29-refonte-v2-gold.md § 4-5, decisions 29/11;
 * contract docs/contracts/refonte-v2-data.md § Or): per role, the distribution of each indicator in a reference sample,
 * so the radar puts an axis at the player's PERCENTILE and the Stats table shows a reference median.
 *
 * Two sources, both 0 € and with no request at run time (a table frozen in the app, built by
 * scripts/build-rank-reference.ts):
 *  - `lobbies`: the ranked solo games already in the local cache (the lobbies of the tracked accounts, Emerald / Diamond
 *    today). Riot puts no rank on a match participant, so its label is « joueurs de ton niveau », never a rank.
 *  - `emerald2`: a sample of Emerald II players read once per patch through the free Riot API (dev script). Label
 *    « Émeraude mid ». Preferred when present.
 * Current season only: a table carries its season and is ignored once the season moves.
 *
 * Pure, light (no engine import: the radar reads it in the renderer). Building a table is in rankReferenceBuild.ts, whose
 * metric definitions follow riotClient.ts `parseMatchStats` (the figures computeAverages() averages).
 */


export const RANK_REFERENCE_VERSION = 1
/** Percentiles stored for each metric (the ends are p2 / p98 so one outlier never sets the scale). */
export const REFERENCE_PERCENTILES = [2, 10, 20, 30, 40, 50, 60, 70, 80, 90, 98] as const

export type ReferenceSource = 'lobbies' | 'emerald2'
export type ReferenceRole = 'TOP' | 'JUNGLE' | 'MIDDLE' | 'BOTTOM' | 'UTILITY'
export const REFERENCE_ROLES: readonly ReferenceRole[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

/**
 * Metric keys: the radar axis keys (fundamentalsRadarCore.ts) plus the Stats indicators. `lowerIsBetter` metrics score
 * 100 − percentile. `rate` metrics are 0/1 per game (first blood): only their mean is meaningful.
 */
export const REFERENCE_METRICS = {
  kda: {}, csm: {}, goldm: {}, dmgm: {}, kp: {}, fb: { rate: true },
  cs15: { timeline: true }, xp15: { timeline: true }, gold15: { timeline: true },
  goldDiff15: { timeline: true }, csDiff15: { timeline: true }, xpDiff15: { timeline: true },
  deaths: { lowerIsBetter: true }, deathsBefore15: { timeline: true, lowerIsBetter: true },
  vspm: {}, vsdiff: {}, pinks: {}, wardkill: {}, impact: {}, cc: {},
  // « Moteur nuit » (30/11, timelineFigures.ts): lane at 10:00, recalls, vision before objectives. `neutral`: no better side
  // (an earlier first recall is not better in itself): the median only, never a score.
  goldDiff10: { timeline: true }, xpDiff10: { timeline: true }, csDiff10: { timeline: true },
  firstRecallSec: { timeline: true, neutral: true }, firstRecallSpent: { timeline: true }, recallSpent: { timeline: true },
  visionObjWards: { timeline: true }, visionObjLead: { timeline: true },
  // Antigravity cross-check (30/11): early game, Baron power play, Riot `challenges`.
  jungleCsAt3: { timeline: true }, // Rare counts (median 0): their mean per game only, like a rate.
  level6SpikeDeaths: { timeline: true, lowerIsBetter: true, rate: true }, firstClearGankDeaths: { timeline: true, lowerIsBetter: true, rate: true },
  baronPowerPlay: { timeline: true },
  scuttleCrabKills: {}, initialCrabCount: {}, enemyJungleMonsterKills: {}, buffsStolen: {}, soloKills: {}, laneMinionsFirst10Minutes: {},
  wardTakedownsBefore20M: {}, controlWardsPlaced: {},
} as const satisfies Record<string, { rate?: boolean; timeline?: boolean; lowerIsBetter?: boolean; neutral?: boolean }>
export type ReferenceMetric = keyof typeof REFERENCE_METRICS
export const REFERENCE_META = REFERENCE_METRICS as Record<ReferenceMetric, { rate?: boolean; timeline?: boolean; lowerIsBetter?: boolean; neutral?: boolean }>

export interface MetricReference {
  n: number
  mean: number
  /** Values at REFERENCE_PERCENTILES; absent for a rate metric. */
  q?: number[]
}
export interface RankReferenceTable {
  v: number
  source: ReferenceSource
  /** i18n key of the label: refonte.reference.lobbies (« joueurs de ton niveau ») / refonte.reference.emerald2 (« Émeraude mid »). */
  labelKey: string
  /** Season year (current season only) and the game versions sampled. */
  season: number
  patches: string[]
  builtAt: string
  games: number
  /** Ranked solo, at least `minDurationSec`. */
  queueId: 420
  minDurationSec: number
  roles: Partial<Record<ReferenceRole, Partial<Record<ReferenceMetric, MetricReference>>>>
}
export interface RankReferenceFile { v: number; tables: RankReferenceTable[] }

export const MIN_REFERENCE_DURATION_SEC = 900

// ── Reading a table ─────────────────────────────────────────────────────────────────────────────────────────────

/** The table to use: the Emerald II sample when it exists for the season, else the lobbies; null when none fits. */
export function pickReference(file: RankReferenceFile | null | undefined, season: number): RankReferenceTable | null {
  const ok = (file?.tables ?? []).filter((t) => t.v === RANK_REFERENCE_VERSION && t.season === season)
  return ok.find((t) => t.source === 'emerald2') ?? ok.find((t) => t.source === 'lobbies') ?? null
}

/** Percentile (0-100) of `value` in a metric's reference, linear between the stored points; null without quantiles. */
export function percentileOf(value: number | null | undefined, ref: MetricReference | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || !ref?.q?.length) return null
  const q = ref.q, P = REFERENCE_PERCENTILES
  if (value <= q[0]) return P[0] / 2
  if (value >= q[q.length - 1]) return 100 - (100 - P[P.length - 1]) / 2
  for (let i = 1; i < q.length; i++) {
    if (value <= q[i]) {
      const span = q[i] - q[i - 1]
      // Equal points (a metric that is 0 for many games): the middle of the flat stretch.
      const f = span > 0 ? (value - q[i - 1]) / span : 0.5
      return Math.round(P[i - 1] + f * (P[i] - P[i - 1]))
    }
  }
  return null
}

/** The radar / Stats score of a value: its percentile, reversed for a lower-is-better metric (deaths). */
export function referenceScore(table: RankReferenceTable | null, role: string | null | undefined, metric: ReferenceMetric, value: number | null | undefined): number | null {
  const k = normRole(role)
  const r = k ? table?.roles?.[k]?.[metric] : null
  if (REFERENCE_META[metric].neutral) return null
  const p = percentileOf(value, r)
  if (p == null) return null
  return REFERENCE_META[metric].lowerIsBetter ? 100 - p : p
}

/** The reference median of a metric for a role (the Stats table « référence »); the mean for a rate metric. */
export function referenceMedian(table: RankReferenceTable | null, role: string | null | undefined, metric: ReferenceMetric): number | null {
  const k = normRole(role)
  const r = k ? table?.roles?.[k]?.[metric] : null
  if (!r) return null
  return r.q ? r.q[REFERENCE_PERCENTILES.indexOf(50)] : r.mean
}

/** Riot teamPosition (or a common alias) → a reference role; null for an unknown role (no reference, never a guess). */
const normRole = (role: string | null | undefined): ReferenceRole | null => {
  const r = String(role ?? '').toUpperCase()
  if (r === 'SUPPORT') return 'UTILITY'
  if (r === 'MID') return 'MIDDLE'
  if (r === 'ADC' || r === 'BOT') return 'BOTTOM'
  return (REFERENCE_ROLES as readonly string[]).includes(r) ? (r as ReferenceRole) : null
}
export const isLowerBetter = (m: ReferenceMetric): boolean => !!REFERENCE_META[m].lowerIsBetter
