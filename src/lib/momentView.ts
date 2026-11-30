import type { GameMoment } from './microReview/gameMoments'
import type { SeverityLevel } from './severity'
import { nf } from '@/lib/format'

/** A moment of the game in the one vocabulary: its severity for a mistake, `!` for a good moment, `○` for a missed one. */
export function levelOfMoment(m: Pick<GameMoment, 'kind' | 'severity'>): SeverityLevel {
  if (m.kind === 'good') return 'good'
  if (m.kind === 'missed') return 'missed'
  return m.severity ?? 'moyenne'
}

/** « −1 120 g » / « +900 g », a zero as « 0 g ». */
export function formatGold(g: number): string {
  const sign = g > 0 ? '+' : g < 0 ? '−' : ''
  return `${sign}${nf(Math.abs(Math.round(g)))} g`
}

/** Where « Clip » opens: the recording at the right second, or null without a reliable recording. */
export function clipHref(m: Pick<GameMoment, 'recordingId' | 'clipSec'>): string | null {
  return m.recordingId && m.clipSec != null ? `/record/${m.recordingId}?at=${Math.round(m.clipSec)}` : null
}

/** The moments to show first: the block's `top` keys in order of time, else the three biggest in absolute gold. */
export function topMoments(moments: readonly GameMoment[], top: readonly string[] | undefined, n = 3): GameMoment[] {
  const keyed = top && top.length ? moments.filter((m) => top.includes(m.key)) : []
  const pick = keyed.length ? keyed : [...moments].sort((a, b) => Math.abs(b.gold) - Math.abs(a.gold)).slice(0, n)
  return pick.sort((a, b) => a.tSec - b.tSec)
}

/** The worst moment: the mistake that cost the most gold. */
export function worstMoment(moments: readonly GameMoment[]): GameMoment | null {
  return moments.filter((m) => m.kind === 'mistake').sort((a, b) => a.gold - b.gold)[0] ?? null
}
