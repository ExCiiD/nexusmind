import { SEVERITY } from '@/lib/severity'
/**
 * Direction A « partie annotée » (DECISIONS 29/11, docs/design/refonte-ui/DIRECTION.md): a moment is written like an
 * annotated chess move — time, fact, severity glyph. In the record player a mistake's severity is 1 moyenne `?!`,
 * 2 grave `?`, 3 fatale `??` (RECORD_PLAYER.md). The glyph always doubles the colour, the word stays in the
 * tooltip and for screen readers. Data colours are the same in every theme.
 */
export type Severity = 1 | 2 | 3

export const SEVERITY_GLYPH: Record<Severity, string> = { 1: '?!', 2: '?', 3: '??' }

/** Glyph colours: the v2 data tokens (src/lib/severity.ts, DIRECTION.md § V1). */
export const SEVERITY_COLOR: Record<Severity, string> = { 1: SEVERITY.moyenne.color, 2: SEVERITY.grave.color, 3: SEVERITY.fatale.color }

export function severityOf(m: { severity?: number | null }): Severity {
  const s = Math.round(Number(m.severity ?? 2))
  return s <= 1 ? 1 : s >= 3 ? 3 : 2
}

/** Fixed data colours (DIRECTION § 4), never redefined per theme. */
export const DATA_COLOR = {
  win: 'var(--win)',
  loss: 'var(--fatale)',
  side: 'var(--blue)',
} as const
