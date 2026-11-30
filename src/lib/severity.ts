/**
 * The single severity vocabulary (refonte v2, docs/design/refonte-ui/DIRECTION.md § V1): the same word, glyph and
 * colour in the record player, the review, the Mistake Lab, the dashboard, the player sheet and the site. « Critique »
 * is gone (it meant `?` here and `??` in the player). The glyph always doubles the colour; the word is in the tooltip
 * and for screen readers.
 */
export type SeverityLevel = 'fatale' | 'grave' | 'moyenne' | 'anodine' | 'missed' | 'good'

export interface SeverityDef {
  level: SeverityLevel
  glyph: string
  /** CSS colour (a theme-independent data token, src/index.css). */
  color: string
  /** Height of the timeline marker in px: height doubles the severity too (R8). */
  markerPx: number
  /** The value stored on a mistake (`severity`), null for what is not a stored severity. */
  stored: 1 | 2 | 3 | null
}

export const SEVERITY: Record<SeverityLevel, SeverityDef> = {
  fatale: { level: 'fatale', glyph: '??', color: 'var(--fatale)', markerPx: 12, stored: 3 },
  grave: { level: 'grave', glyph: '?', color: 'var(--grave)', markerPx: 9, stored: 2 },
  moyenne: { level: 'moyenne', glyph: '?!', color: 'var(--text)', markerPx: 6, stored: 1 },
  anodine: { level: 'anodine', glyph: '·', color: 'var(--text-low)', markerPx: 3, stored: null },
  /** A missed opportunity is not a severity: it never counts as a mistake. */
  missed: { level: 'missed', glyph: '○', color: 'var(--text)', markerPx: 6, stored: null },
  good: { level: 'good', glyph: '!', color: 'var(--win)', markerPx: 9, stored: null },
}

/** Display order of the scale, worst first. */
export const SEVERITY_ORDER: readonly SeverityLevel[] = ['fatale', 'grave', 'moyenne', 'anodine']

/** The stored severity (1 moyenne, 2 grave, 3 fatale) as a level. Anything else reads as grave. */
export function severityLevelOf(stored: number | null | undefined): SeverityLevel {
  const s = Math.round(Number(stored ?? 2))
  return s <= 1 ? 'moyenne' : s >= 3 ? 'fatale' : 'grave'
}

/** Proposed thresholds (to settle with Engine, then published in the app): the cost of the mistake in gold-equivalents. */
export const SEVERITY_THRESHOLDS = { fatale: 1000, grave: 400, moyenne: 150 } as const

/**
 * The level of a mistake from what it cost: fatale at 1 000 g or a major objective lost (Baron, Soul, inhibitor);
 * grave at 400 to 999 g or a dragon, Herald or tower; moyenne at 150 to 399 g; below that anodine.
 */
export function severityOfCost(gold: number, objective?: 'major' | 'minor' | null): SeverityLevel {
  if (gold >= SEVERITY_THRESHOLDS.fatale || objective === 'major') return 'fatale'
  if (gold >= SEVERITY_THRESHOLDS.grave || objective === 'minor') return 'grave'
  if (gold >= SEVERITY_THRESHOLDS.moyenne) return 'moyenne'
  return 'anodine'
}

/** A Mistake Lab tier (fatal / critical / medium / trivial) in the one vocabulary: fatale, grave, moyenne, anodine. */
export function levelOfTier(tier: 'fatal' | 'critical' | 'medium' | 'trivial'): SeverityLevel {
  return tier === 'fatal' ? 'fatale' : tier === 'critical' ? 'grave' : tier === 'medium' ? 'moyenne' : 'anodine'
}
