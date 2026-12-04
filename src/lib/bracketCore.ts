/**
 * Lot 26 (04/12/2026, DECISIONS « Lot 26, les 12 points tranchés », docs/notes/RAPPORT_TOURNOIS_04-12.md § 2): the
 * bracket engine. Pure, no I/O. It follows OUR team through a tournament: after a result it proposes the next match
 * (its stage) or the final place. The manager can always change what it proposes; nothing is locked.
 *
 *  - Single elimination: a win goes to the next round; a loss in round `roundFromEnd = e` places the team 2^e + 1 to
 *    2^(e+1) (final → 2, semi → 3-4, quarters → 5-8), or plays the third-place match after a semi when the tournament
 *    has one (P5).
 *  - Double elimination (the user's example, 8 teams): a loss in upper round r (from the start) drops to lower round 1
 *    when r = 1, else to lower round 2(r−1); a loss in the lower bracket is out (P3); the two bracket winners meet in the
 *    grand final, played twice when the lower-bracket team wins the first one and the tournament has a reset (P4).
 *  - Pools: only our matches are followed (P10); the manager says « qualifiés » and the bracket starts at firstStage.
 *  - Rounds are counted from the end (0 = final, 1 = semi, 2 = quarters, 3 = « 8e de finale » …): the user's menu
 *    « 64e … finale », whatever the bracket's size. In the lower bracket, beyond the quarters: « Tour n » from its start.
 */

export type BracketFormat = 'single' | 'double'
export const BRACKET_SIZES = [4, 8, 16, 32, 64, 128] as const
export type BracketSize = (typeof BRACKET_SIZES)[number]

export interface BracketConfig {
  format: BracketFormat
  /** Teams in the bracket (the power of 2 above the number of teams). */
  size: BracketSize
  /** Double elimination: the grand final is played again when the lower-bracket team wins it (P4, off by default). */
  grandFinalReset: boolean
  /** Single elimination: the two semi-final losers play for third place (P5). */
  thirdPlaceMatch: boolean
}

export type Stage =
  | { phase: 'pool'; pool?: string | null }
  | { phase: 'single' | 'upper' | 'lower'; roundFromEnd: number }
  | { phase: 'third_place' }
  /** `fromLower`: we reached it through the lower bracket; `reset`: the second grand final. */
  | { phase: 'grand_final'; fromLower: boolean; reset: boolean }

export type Outcome = 'win' | 'loss'

export type Next =
  | { kind: 'match'; stage: Stage }
  | { kind: 'out'; placeFrom: number; placeTo: number }
  | { kind: 'champion' }

const log2 = (n: number) => Math.round(Math.log2(n))

/** Rounds of the upper (or single-elimination) bracket: 3 for 8 teams (quarters, semi, final). */
export const upperRounds = (size: BracketSize): number => log2(size)
/** Rounds of the lower bracket: 4 for 8 teams (Tour 1, quarters, semi, final), as in the user's example. */
export const lowerRounds = (size: BracketSize): number => 2 * (log2(size) - 1)

/** Matches of lower round j (1-based from its start), with N teams: N/4 in round 1, then N / 2^(⌈j/2⌉ + 1). */
export function lowerRoundMatches(size: BracketSize, j: number): number {
  return j === 1 ? size / 4 : size / 2 ** (Math.ceil(j / 2) + 1)
}

/** The first bracket match (the upper bracket in double elimination). */
export function firstStage(cfg: BracketConfig): Stage {
  return { phase: cfg.format === 'double' ? 'upper' : 'single', roundFromEnd: upperRounds(cfg.size) - 1 }
}

/** Whether a stage exists in that bracket (a stage typed by the manager is checked before the engine reads it). */
export function isValidStage(cfg: BracketConfig, stage: Stage): boolean {
  switch (stage.phase) {
    case 'pool': return true
    case 'single': return cfg.format === 'single' && Number.isInteger(stage.roundFromEnd) && stage.roundFromEnd >= 0 && stage.roundFromEnd < upperRounds(cfg.size)
    case 'third_place': return cfg.format === 'single' && cfg.thirdPlaceMatch
    case 'upper': return cfg.format === 'double' && Number.isInteger(stage.roundFromEnd) && stage.roundFromEnd >= 0 && stage.roundFromEnd < upperRounds(cfg.size)
    case 'lower': return cfg.format === 'double' && Number.isInteger(stage.roundFromEnd) && stage.roundFromEnd >= 0 && stage.roundFromEnd < lowerRounds(cfg.size)
    case 'grand_final': return cfg.format === 'double' && (!stage.reset || cfg.grandFinalReset)
  }
}

const out = (placeFrom: number, placeTo: number): Next => ({ kind: 'out', placeFrom, placeTo })
const match = (stage: Stage): Next => ({ kind: 'match', stage })

/**
 * What follows a result: the next match, the final place, or the title. A stage that does not exist in that bracket
 * throws INVALID_STAGE (the screen then asks the manager). A pool match never says what follows: afterPools does.
 */
export function nextStage(cfg: BracketConfig, stage: Stage, outcome: Outcome): Next {
  if (!isValidStage(cfg, stage) || stage.phase === 'pool') throw new Error('INVALID_STAGE')
  const win = outcome === 'win'
  switch (stage.phase) {
    case 'single': {
      const e = stage.roundFromEnd
      if (win) return e === 0 ? { kind: 'champion' } : match({ phase: 'single', roundFromEnd: e - 1 })
      if (e === 0) return out(2, 2)
      if (e === 1 && cfg.thirdPlaceMatch) return match({ phase: 'third_place' })
      return out(2 ** e + 1, 2 ** (e + 1))
    }
    case 'third_place':
      return win ? out(3, 3) : out(4, 4)
    case 'upper': {
      const e = stage.roundFromEnd
      if (win) return e === 0 ? match({ phase: 'grand_final', fromLower: false, reset: false }) : match({ phase: 'upper', roundFromEnd: e - 1 })
      const r = upperRounds(cfg.size) - e // 1-based from the start
      const j = r === 1 ? 1 : 2 * (r - 1)
      return match({ phase: 'lower', roundFromEnd: lowerRounds(cfg.size) - j })
    }
    case 'lower': {
      const e = stage.roundFromEnd
      if (win) return e === 0 ? match({ phase: 'grand_final', fromLower: true, reset: false }) : match({ phase: 'lower', roundFromEnd: e - 1 })
      const j = lowerRounds(cfg.size) - e
      let before = 0
      for (let i = 1; i < j; i++) before += lowerRoundMatches(cfg.size, i)
      const here = lowerRoundMatches(cfg.size, j)
      return out(cfg.size - before - here + 1, cfg.size - before)
    }
    case 'grand_final': {
      if (stage.reset) return win ? { kind: 'champion' } : out(2, 2)
      // The reset is played when the lower-bracket team wins the first grand final.
      const resetPlayed = cfg.grandFinalReset && (stage.fromLower ? win : !win)
      if (resetPlayed) return match({ phase: 'grand_final', fromLower: stage.fromLower, reset: true })
      return win ? { kind: 'champion' } : out(2, 2)
    }
  }
}

/** The end of the pools (P10): qualified → the bracket's first match; else out, the manager types the place. */
export function afterPools(cfg: BracketConfig, qualified: boolean): Next | { kind: 'eliminated_in_pools' } {
  return qualified ? match(firstStage(cfg)) : { kind: 'eliminated_in_pools' }
}

/** The user's menu, by matches in the round (« 8e de finale » = 8 matches, 16 teams): final … sixty_fourth (« 64e »). */
export type RoundName = 'final' | 'semi' | 'quarter' | 'eighth' | 'sixteenth' | 'thirty_second' | 'sixty_fourth'
const ROUND_NAMES: readonly RoundName[] = ['final', 'semi', 'quarter', 'eighth', 'sixteenth', 'thirty_second', 'sixty_fourth']

/**
 * What the screens name a stage (i18n keys of Front): the round's name, the bracket, « Tour n » in the lower bracket
 * beyond the quarters (« Tour 1 » for 8 teams, as in the example), the grand final and its reset.
 */
export function stageName(cfg: BracketConfig, stage: Stage):
  | { phase: 'pool'; pool: string | null }
  | { phase: 'single' | 'upper'; round: RoundName }
  | { phase: 'lower'; round: RoundName | { tour: number } }
  | { phase: 'third_place' }
  | { phase: 'grand_final'; reset: boolean } {
  switch (stage.phase) {
    case 'pool': return { phase: 'pool', pool: stage.pool ?? null }
    case 'single':
    case 'upper': return { phase: stage.phase, round: ROUND_NAMES[stage.roundFromEnd] ?? 'sixty_fourth' }
    case 'lower': return { phase: 'lower', round: stage.roundFromEnd <= 2 ? ROUND_NAMES[stage.roundFromEnd] : { tour: lowerRounds(cfg.size) - stage.roundFromEnd } }
    case 'third_place': return { phase: 'third_place' }
    case 'grand_final': return { phase: 'grand_final', reset: stage.reset }
  }
}

// ── Results and places ──────────────────────────────────────────────────────

export type BestOf = 'bo1' | 'bo3' | 'bo5'
export const winsNeeded = (bo: BestOf): number => (bo === 'bo1' ? 1 : bo === 'bo3' ? 2 : 3)
export const maxGames = (bo: BestOf): number => (bo === 'bo1' ? 1 : bo === 'bo3' ? 3 : 5)

/**
 * A series' result from the games counted (the same rule as the server's private.tournament_match_tally): one side
 * reaches the wins its format needs → won / lost; more games than the format allows → ambiguous (a warm-up counted);
 * otherwise undetermined (a game missing). Ambiguous and undetermined ask the session's responsible.
 */
export function seriesResult(bo: BestOf, wins: number, losses: number): 'win' | 'loss' | 'undetermined' | 'ambiguous' {
  if (wins + losses > maxGames(bo)) return 'ambiguous'
  if (wins >= winsNeeded(bo)) return 'win'
  if (losses >= winsNeeded(bo)) return 'loss'
  return 'undetermined'
}

/** The trophy room's reward for a final place: trophy (1), medal (2, 3), « Top x » beyond (shared places: « Top 5-6 », P6). */
export function rewardOf(placeFrom: number, placeTo: number = placeFrom): { tier: 'trophy' | 'medal' | 'top'; label: string } {
  if (placeFrom === 1) return { tier: 'trophy', label: '1' }
  if (placeFrom <= 3 && placeTo === placeFrom) return { tier: 'medal', label: String(placeFrom) }
  return { tier: 'top', label: placeTo > placeFrom ? `${placeFrom}-${placeTo}` : String(placeFrom) }
}

/**
 * The opacity of a player's reward (DECISIONS 04/12 « Lot 26, maquette : précisions »): 30 % + 70 % × the share of the
 * tournament's games they played, so 100 % only with every game (a sub is fainter).
 */
export function rewardOpacity(gamesPlayed: number, gamesTotal: number): number {
  if (!(gamesTotal > 0)) return 1
  const share = Math.max(0, Math.min(1, gamesPlayed / gamesTotal))
  return Math.round((0.3 + 0.7 * share) * 1000) / 1000
}
