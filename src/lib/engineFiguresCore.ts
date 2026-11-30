/**
 * « Moteur nuit » (30/11, contract docs/contracts/refonte-v2-data.md § Moteur nuit): the timeline figures of the player's
 * last games (microReview/timelineFigures.ts), averaged for the Stats screen and set against the rank reference
 * (« joueurs de ton niveau »). Figures only. Pure, light: it reads finished per-game figures.
 */
import type { TimelineFigures, FigureMetric } from './microReview/timelineFigures'
import { FIGURE_METRICS, figureValues } from './microReview/timelineFigures'
import { referenceMedian, referenceScore, type RankReferenceTable } from './rankReferenceCore'

export const ENGINE_FIGURES_VERSION = 1
export const ENGINE_FIGURES_WINDOW = 20

export interface FigureGame { matchId: string; playedAt: number; win: boolean; role: string | null; queueId: number; figures: TimelineFigures }

export interface FigureStat {
  metric: FigureMetric
  /** Mean over the games that have a value; null without one. */
  value: number | null
  n: number
  /** Reference median of the role (raw unit); null without a reference. */
  referenceMedian: number | null
  /** 0-100: where the player's mean sits in the reference games of the role (lower-is-better reversed); null for a neutral metric. */
  score: number | null
}

export interface EngineFigures {
  v: number
  games: number
  /** The games of the window that had no cached timeline (not counted). */
  withoutTimeline: number
  role: string | null
  /** i18n key of the reference label, null without a reference. */
  referenceLabelKey: string | null
  metrics: FigureStat[]
  vision: {
    objectives: number
    /** Objectives taken by the team when it was ahead / behind in vision in the 90 s before (n, taken). */
    ahead: { n: number; taken: number }
    behind: { n: number; taken: number }
  }
  recalls: { total: number; small: number; earlyPerGame: number | null }
}

const round = (x: number) => (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 100) / 100)

/** Most played role of the games (ties: the most recent game's). */
export function mainRole(games: readonly FigureGame[]): string | null {
  const n = new Map<string, number>()
  for (const g of games) if (g.role) n.set(g.role, (n.get(g.role) ?? 0) + 1)
  let best: string | null = null
  for (const g of games) if (g.role && (best == null || n.get(g.role)! > n.get(best)!)) best = g.role
  return best
}

/** `games`: newest first, already filtered (season, queue, role) and cut to the window. */
export function buildEngineFigures(games: readonly FigureGame[], reference: RankReferenceTable | null, opts: { role?: string | null; withoutTimeline?: number } = {}): EngineFigures {
  const role = opts.role ?? mainRole(games)
  const values = games.map((g) => figureValues(g.figures))
  const metrics: FigureStat[] = FIGURE_METRICS.map((metric) => {
    const xs = values.map((v) => v[metric]).filter((x): x is number => x != null && Number.isFinite(x))
    const value = xs.length ? round(xs.reduce((s, x) => s + x, 0) / xs.length) : null
    return {
      metric, value, n: xs.length,
      referenceMedian: reference && role ? referenceMedian(reference, role, metric) : null,
      score: reference && role && value != null ? referenceScore(reference, role, metric, value) : null,
    }
  })
  const ahead = { n: 0, taken: 0 }, behind = { n: 0, taken: 0 }
  let objectives = 0
  for (const g of games) for (const o of g.figures.vision.objectives) {
    objectives++
    const b = o.team > o.enemy ? ahead : o.team < o.enemy ? behind : null
    if (b) { b.n++; if (o.ours) b.taken++ }
  }
  const total = games.reduce((s, g) => s + g.figures.recalls.list.length, 0)
  return {
    v: ENGINE_FIGURES_VERSION, games: games.length, withoutTimeline: opts.withoutTimeline ?? 0, role,
    referenceLabelKey: reference?.labelKey ?? null, metrics,
    vision: { objectives, ahead, behind },
    recalls: {
      total, small: games.reduce((s, g) => s + g.figures.recalls.small, 0),
      earlyPerGame: games.length ? round(games.reduce((s, g) => s + g.figures.recalls.early, 0) / games.length) : null,
    },
  }
}
