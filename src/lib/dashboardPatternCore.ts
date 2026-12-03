/**
 * Dashboard › « Pattern et progression » (DECISIONS 03/12), full screen only. Two lines over the last 6 games:
 * - the most present mistake: the Labo d'erreurs tag seen most often in those games (occurrences, games touched);
 * - the biggest progress: the Empreinte axis that rose the most, last 6 games against the 6 before — the points come
 *   from the Empreinte's own builder (buildFundamentalsRadar: same axes, same scales), this only picks the axis.
 * Pure.
 */
import type { RadarAxisPoint } from './fundamentalsRadarCore'
import type { MistakeOccurrence } from './mistakeInsights'

export const PATTERN_GAMES = 6
/** Under this many games, the card shows a short empty state. */
export const PATTERN_MIN_GAMES = 3

export interface TopMistake { slug: string; label: string; count: number; games: number }

/** The tag seen most often in these games (ties: more games touched, then the label); null without any. */
export function topMistake(occurrences: readonly Pick<MistakeOccurrence, 'tag' | 'game'>[], gameIds: ReadonlySet<string>): TopMistake | null {
  const byTag = new Map<string, { label: string; count: number; games: Set<string> }>()
  for (const o of occurrences) {
    if (!gameIds.has(o.game.id)) continue
    const e = byTag.get(o.tag.slug) ?? { label: o.tag.label, count: 0, games: new Set<string>() }
    e.count++
    e.games.add(o.game.id)
    byTag.set(o.tag.slug, e)
  }
  const best = [...byTag.entries()].sort(([, a], [, b]) => b.count - a.count || b.games.size - a.games.size || a.label.localeCompare(b.label))[0]
  return best ? { slug: best[0], label: best[1].label, count: best[1].count, games: best[1].games.size } : null
}

/** The axis with the largest rise (recent score − older score, both known), only when it did rise; null otherwise. */
export function biggestProgress(points: readonly RadarAxisPoint[]): (RadarAxisPoint & { gain: number }) | null {
  let best: (RadarAxisPoint & { gain: number }) | null = null
  for (const p of points) {
    if (p.recentScore == null || p.snapshotScore == null) continue
    const gain = p.recentScore - p.snapshotScore
    if (gain > 0 && (!best || gain > best.gain)) best = { ...p, gain }
  }
  return best
}
