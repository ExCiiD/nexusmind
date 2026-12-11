import type { TFunction } from 'i18next'
import { gameOutcome, type GameOutcome, type GameResultFields } from './gameResult'

/**
 * 11/12 (Chief, suite du winrate suspect): how a view writes a game's result. A custom Riot never returned
 * (`live_…`) and a remake under 5 min are neither V nor D: « ? » and « R », in a neutral tone, never red.
 */
export function outcomeOf(g: GameResultFields): GameOutcome { return gameOutcome(g) }

export function outcomeShort(t: TFunction, o: GameOutcome): string {
  return t(`gameResult.${o}Short`)
}

export function outcomeLong(t: TFunction, o: GameOutcome): string {
  return t(`gameResult.${o}`)
}

/** The hover text: the long word, and for a game without a result, why. */
export function outcomeTitle(t: TFunction, o: GameOutcome): string {
  return o === 'unknown' || o === 'remake' ? `${t(`gameResult.${o}`)} — ${t(`gameResult.${o}Help`)}` : t(`gameResult.${o}`)
}

/** Text colour: green / red for a result, the quiet ink otherwise. */
export function outcomeText(o: GameOutcome): string {
  return o === 'win' ? 'text-win' : o === 'loss' ? 'text-fatale' : 'text-ink-low'
}

/** Border + text, for the small square chips (Historique, Session). */
export function outcomeChip(o: GameOutcome): string {
  return o === 'win' ? 'border-win/60 text-win' : o === 'loss' ? 'border-fatale/60 text-fatale' : 'border-rule-strong text-ink-low'
}

/** Fill, for the form bars and tiles. */
export function outcomeFill(o: GameOutcome): string {
  return o === 'win' ? 'bg-win' : o === 'loss' ? 'bg-fatale' : 'bg-ink-low/50'
}
