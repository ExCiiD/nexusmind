import type { Verdict } from '@/lib/matchupBoardCore'

/** Verdict → theme colour (every palette defines these): green for a free lane, gold for a skill matchup, red for a counter. */
export const VERDICT_VAR: Record<Verdict, string> = {
  free: 'var(--win)',
  favorable: 'var(--series-teal)',
  skill: 'var(--series-gold)',
  hard: 'var(--grave)',
  counter: 'var(--fatale)',
}
