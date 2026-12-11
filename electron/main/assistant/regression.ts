/**
 * Assistant — A4 "what matters for you": a local logistic regression between
 * per-game features and victory. Plain TypeScript, batch gradient descent
 * with L2 regularisation on standardised features. The output is a ranking
 * of fundamentals by how strongly they move this player's win probability.
 *
 * It is a correlation on a small sample, not causality — the UI says so.
 */

import { mean, stdDev, withResult, type GameFeatures, type Metric } from './features'

export interface LogisticModel {
  weights: number[]
  bias: number
}

export interface FitOptions {
  l2?: number
  learningRate?: number
  iterations?: number
}

export function sigmoid(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-z))
  const e = Math.exp(z)
  return e / (1 + e)
}

export function predict(model: LogisticModel, x: number[]): number {
  let z = model.bias
  for (let j = 0; j < x.length; j++) z += model.weights[j] * x[j]
  return sigmoid(z)
}

/** Batch gradient descent on the L2-regularised log-loss. */
export function fitLogistic(X: number[][], y: number[], opts: FitOptions = {}): LogisticModel {
  const l2 = opts.l2 ?? 0.1
  const lr = opts.learningRate ?? 0.3
  const iterations = opts.iterations ?? 800
  const n = X.length
  const d = X[0]?.length ?? 0
  const w = new Array<number>(d).fill(0)
  let b = 0
  if (n === 0) return { weights: w, bias: b }
  for (let it = 0; it < iterations; it++) {
    const gw = new Array<number>(d).fill(0)
    let gb = 0
    for (let i = 0; i < n; i++) {
      let z = b
      for (let j = 0; j < d; j++) z += w[j] * X[i][j]
      const err = sigmoid(z) - y[i]
      for (let j = 0; j < d; j++) gw[j] += err * X[i][j]
      gb += err
    }
    for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / n + l2 * w[j])
    b -= lr * (gb / n)
  }
  return { weights: w, bias: b }
}

/** Candidate features and the fundamental each one is evidence for. */
export const DRIVER_FEATURES: Array<{ metric: Metric; objectiveId: string }> = [
  { metric: 'csPerMin', objectiveId: 'csing_pathing' },
  { metric: 'visionPerMin', objectiveId: 'vision_control' },
  { metric: 'deaths', objectiveId: 'tempo' },
  { metric: 'deathsBefore10', objectiveId: 'trades' },
  { metric: 'kp', objectiveId: 'map_awareness' },
  { metric: 'goldDiff10', objectiveId: 'wave_management' },
  { metric: 'laneScore', objectiveId: 'matchup_knowledge' },
  { metric: 'objectiveRespected', objectiveId: 'decision_making' },
]

export interface WinDriver {
  metric: Metric
  objectiveId: string
  /** Standardised coefficient (log-odds per 1 sd). */
  coefficient: number
  /** Share of total |coefficient|, 0–1. */
  importance: number
  /**
   * 'higher' = more of it goes with winning, 'lower' = less of it. Since 02/12 it comes from the player's own games
   * split (`split`), never from the model's sign alone: with correlated features (goldDiff10 and laneScore are built
   * from the same lane gaps) the multivariate sign can flip and read « gold gap at 10 → less → more wins ».
   */
  direction: 'higher' | 'lower'
  /**
   * The player's games split in two: gold gaps at 0 (« in your favour » = above 0), other metrics at their median.
   * `deltaPts` = win rate of the favourable side minus the other one, in points (≥ 0 by construction).
   */
  split?: DriverSplit
  /** The model's sign disagrees with the split: correlated with another driver, shown with the split's direction. */
  confounded?: boolean
}

export interface DriverSplit {
  threshold: number
  /** 'zero' for a gap (in your favour or not), 'median' otherwise. */
  kind: 'zero' | 'median'
  above: { n: number; winRate: number }
  below: { n: number; winRate: number }
  favourable: 'above' | 'below'
  deltaPts: number
}

/** Gaps with the lane opponent: split at 0 (« in your favour »). */
const GAP_METRICS: ReadonlySet<Metric> = new Set<Metric>(['goldDiff10', 'goldDiff14'])

/** The player's games split at 0 (gaps) or the median; null when one side has fewer than 3 games. */
export function driverSplit(games: GameFeatures[], metric: Metric): DriverSplit | null {
  // 11/12: only the games with a known result (withResult).
  const rows = withResult(games).map((g) => ({ v: g.values[metric], w: g.values.win ?? 0 })).filter((r): r is { v: number; w: number } => r.v != null)
  if (!rows.length) return null
  const kind: DriverSplit['kind'] = GAP_METRICS.has(metric) ? 'zero' : 'median'
  const sorted = rows.map((r) => r.v).sort((a, b) => a - b)
  const threshold = kind === 'zero' ? 0 : sorted[Math.floor((sorted.length - 1) / 2)]
  const hi = rows.filter((r) => r.v > threshold), lo = rows.filter((r) => r.v <= threshold)
  if (hi.length < 3 || lo.length < 3) return null
  const wr = (xs: Array<{ w: number }>) => Math.round((100 * xs.reduce((s, x) => s + x.w, 0)) / xs.length)
  const above = { n: hi.length, winRate: wr(hi) }, below = { n: lo.length, winRate: wr(lo) }
  const favourable = above.winRate >= below.winRate ? 'above' : 'below'
  return { threshold: Math.round(threshold * 100) / 100, kind, above, below, favourable, deltaPts: Math.abs(above.winRate - below.winRate) }
}

export interface WinDrivers {
  games: number
  drivers: WinDriver[]
}

export const MIN_GAMES_FOR_DRIVERS = 15

/**
 * Fits the model on the player's games and ranks features. Missing values are
 * imputed with the feature mean (0 after standardisation); features with less
 * than 60 % coverage or no variance are skipped. Returns null with too little
 * data or when the player has (almost) only wins or only losses.
 */
export function rankWinDrivers(allGames: GameFeatures[], opts: FitOptions = {}): WinDrivers | null {
  // 11/12: a remake or a custom Riot never returned has no result to explain (withResult).
  const games = withResult(allGames)
  if (games.length < MIN_GAMES_FOR_DRIVERS) return null
  const y = games.map((g) => g.values.win ?? 0)
  const wins = y.filter((v) => v === 1).length
  if (wins < 4 || games.length - wins < 4) return null

  const used: Array<{ metric: Metric; objectiveId: string; m: number; sd: number }> = []
  for (const f of DRIVER_FEATURES) {
    const xs = games.map((g) => g.values[f.metric]).filter((v): v is number => v != null)
    if (xs.length < games.length * 0.6) continue
    const m = mean(xs)
    const sd = stdDev(xs)
    if (m == null || sd == null || sd < 1e-9) continue
    used.push({ ...f, m, sd })
  }
  if (used.length === 0) return null

  const X = games.map((g) => used.map((u) => {
    const v = g.values[u.metric]
    return v == null ? 0 : (v - u.m) / u.sd
  }))
  const model = fitLogistic(X, y, opts)
  const total = model.weights.reduce((a, w) => a + Math.abs(w), 0) || 1
  const drivers = used
    .map((u, j) => ({
      metric: u.metric,
      objectiveId: u.objectiveId,
      coefficient: model.weights[j],
      importance: Math.abs(model.weights[j]) / total,
      direction: (model.weights[j] >= 0 ? 'higher' : 'lower') as 'higher' | 'lower',
    }))
    .map((d) => {
      const split = driverSplit(games, d.metric)
      if (!split) return d
      const direction = (split.favourable === 'above' ? 'higher' : 'lower') as 'higher' | 'lower'
      return { ...d, direction, split, ...(direction !== d.direction ? { confounded: true } : {}) }
    })
    .sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient))
  return { games: games.length, drivers }
}
