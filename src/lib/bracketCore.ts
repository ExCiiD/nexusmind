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
 *
 * Tournois v2 (05/12, DECISIONS « Tournois v2 »): any number of teams (odd too). The bracket is the power of 2 at or
 * above it (bracketSizeFor) and the missing teams are byes, given in the first round (upper round 1): a team with a
 * bye starts in round 2 (firstStage(cfg, { bye: true })). Places count only the real teams (« Top 5-6 » with 6 teams,
 * not « Top 5-8 »). One format per phase (pools BO1, bracket BO3, final BO5 …): boForStage.
 */

export type BracketFormat = 'single' | 'double'
export const BRACKET_SIZES = [2, 4, 8, 16, 32, 64, 128] as const
export type BracketSize = (typeof BRACKET_SIZES)[number]

export interface BracketConfig {
  format: BracketFormat
  /** Teams in the bracket (the power of 2 at or above the number of teams). */
  size: BracketSize
  /** The real number of teams (size − teamCount byes); the bracket's size when left out. */
  teamCount?: number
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

/** The bracket for that many teams: the power of 2 at or above it (2 … 128). */
export function bracketSizeFor(teams: number): BracketSize {
  const n = Math.max(2, Math.min(128, Math.ceil(Number.isFinite(teams) ? teams : 2)))
  return (BRACKET_SIZES.find((s) => s >= n) ?? 128) as BracketSize
}

/** The real teams of a bracket (its size when the count is unknown or does not fit). */
export function teamsOf(cfg: Pick<BracketConfig, 'size' | 'teamCount'>): number {
  const n = cfg.teamCount
  // A count the size does not fit (a bracket twice too big) reads as a full bracket.
  return n && Number.isInteger(n) && n > cfg.size / 2 && n <= cfg.size ? n : cfg.size
}

/** The byes of the first round: size − teams. */
export const byeCount = (cfg: Pick<BracketConfig, 'size' | 'teamCount'>): number => cfg.size - teamsOf(cfg)

/** Rounds of the upper (or single-elimination) bracket: 3 for 8 teams (quarters, semi, final). */
export const upperRounds = (size: BracketSize): number => log2(size)
/** Rounds of the lower bracket: 4 for 8 teams (Tour 1, quarters, semi, final), as in the user's example. */
export const lowerRounds = (size: BracketSize): number => 2 * (log2(size) - 1)

/** Matches of lower round j (1-based from its start), with N teams: N/4 in round 1, then N / 2^(⌈j/2⌉ + 1). */
export function lowerRoundMatches(size: BracketSize, j: number): number {
  return j === 1 ? size / 4 : size / 2 ** (Math.ceil(j / 2) + 1)
}

/** The first bracket match (the upper bracket in double elimination); a team with a bye starts one round later. */
export function firstStage(cfg: BracketConfig, opts: { bye?: boolean } = {}): Stage {
  const first = upperRounds(cfg.size) - 1
  const e = opts.bye && byeCount(cfg) > 0 && first > 0 ? first - 1 : first
  return { phase: cfg.format === 'double' ? 'upper' : 'single', roundFromEnd: e }
}

/**
 * The teams knocked out in each lower round (index j − 1), counting the byes: upper round 1 has teams − size/2 real
 * matches, its losers enter lower round 1; a lower round with fewer teams than its slots gives byes too.
 */
export function lowerEliminations(cfg: Pick<BracketConfig, 'size' | 'teamCount'>): number[] {
  const size = cfg.size
  const rounds = lowerRounds(size)
  const out: number[] = []
  let survivors = 0
  for (let j = 1; j <= rounds; j++) {
    const dropIns = j === 1 ? teamsOf(cfg) - size / 2 : j % 2 === 0 ? size / 2 ** (j / 2 + 1) : 0
    const entrants = survivors + dropIns
    const eliminated = Math.max(0, entrants - lowerRoundMatches(size, j))
    out.push(eliminated)
    survivors = entrants - eliminated
  }
  return out
}

/** Whether a stage exists in that bracket (a stage typed by the manager is checked before the engine reads it). */
export function isValidStage(cfg: BracketConfig, stage: Stage): boolean {
  switch (stage.phase) {
    case 'pool': return true
    case 'single': return cfg.format === 'single' && Number.isInteger(stage.roundFromEnd) && stage.roundFromEnd >= 0 && stage.roundFromEnd < upperRounds(cfg.size)
    case 'third_place': return cfg.format === 'single' && cfg.thirdPlaceMatch
    case 'upper': return cfg.format === 'double' && Number.isInteger(stage.roundFromEnd) && stage.roundFromEnd >= 0 && stage.roundFromEnd < upperRounds(cfg.size)
    case 'lower': return cfg.format === 'double' && Number.isInteger(stage.roundFromEnd) && stage.roundFromEnd >= 0 && stage.roundFromEnd < lowerRounds(cfg.size)
    case 'grand_final': return cfg.format === 'double' && lowerRounds(cfg.size) > 0 && (!stage.reset || cfg.grandFinalReset)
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
      return out(2 ** e + 1, Math.min(2 ** (e + 1), teamsOf(cfg)))
    }
    case 'third_place':
      return win ? out(3, 3) : out(4, 4)
    case 'upper': {
      const e = stage.roundFromEnd
      // A 2-team « double elimination » has no lower bracket: the final decides.
      if (lowerRounds(cfg.size) === 0) return win ? { kind: 'champion' } : out(2, 2)
      if (win) return e === 0 ? match({ phase: 'grand_final', fromLower: false, reset: false }) : match({ phase: 'upper', roundFromEnd: e - 1 })
      const r = upperRounds(cfg.size) - e // 1-based from the start
      const j = r === 1 ? 1 : 2 * (r - 1)
      return match({ phase: 'lower', roundFromEnd: lowerRounds(cfg.size) - j })
    }
    case 'lower': {
      const e = stage.roundFromEnd
      if (win) return e === 0 ? match({ phase: 'grand_final', fromLower: true, reset: false }) : match({ phase: 'lower', roundFromEnd: e - 1 })
      const j = lowerRounds(cfg.size) - e
      const elim = lowerEliminations(cfg)
      const before = elim.slice(0, j - 1).reduce((a, x) => a + x, 0)
      const here = Math.max(1, elim[j - 1] ?? 1)
      const last = teamsOf(cfg) - before
      return out(Math.max(3, last - here + 1), last)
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
export const BEST_OFS: readonly BestOf[] = ['bo1', 'bo3', 'bo5']
export const isBestOf = (x: unknown): x is BestOf => x === 'bo1' || x === 'bo3' || x === 'bo5'

/** The phases a tournament gives a format to (tournaments.bo_by_phase). */
export type BoPhase = 'pool' | 'bracket' | 'semi' | 'final' | 'grand_final' | 'third_place'
export const BO_PHASES: readonly BoPhase[] = ['pool', 'bracket', 'semi', 'final', 'grand_final', 'third_place']
export type BoByPhase = Partial<Record<BoPhase, BestOf>>

/**
 * The format of a stage: the pools read « pool »; the final (single, or the winner bracket's) « final »; its semi
 * « semi »; the grand final « grand_final », else « final »; the third-place match « third_place », else « semi »; every
 * other bracket round (the lower bracket's included) « bracket ». A phase left out falls back to « bracket », then to
 * the tournament's default.
 */
export function boForStage(map: BoByPhase | null | undefined, stage: Stage | null | undefined, fallback: BestOf): BestOf {
  const m = map ?? {}
  const pick = (...keys: BoPhase[]): BestOf => {
    for (const k of keys) if (isBestOf(m[k])) return m[k]!
    return fallback
  }
  if (!stage) return pick('bracket')
  switch (stage.phase) {
    case 'pool': return pick('pool')
    case 'grand_final': return pick('grand_final', 'final', 'bracket')
    case 'third_place': return pick('third_place', 'semi', 'bracket')
    case 'single': case 'upper':
      return stage.roundFromEnd === 0 ? pick('final', 'bracket') : stage.roundFromEnd === 1 ? pick('semi', 'bracket') : pick('bracket')
    case 'lower': return pick('bracket')
  }
}

/** A stored map, cleaned: only the known phases and formats (anything else from the base is dropped). */
export function cleanBoByPhase(raw: unknown): BoByPhase | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out: BoByPhase = {}
  for (const k of BO_PHASES) { const v = (raw as Record<string, unknown>)[k]; if (isBestOf(v)) out[k] = v }
  return Object.keys(out).length ? out : null
}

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
/**
 * Counter-audit N18 (10/12): a place range closing at this value is open-ended (« Éliminée en poule », place not
 * given: tournamentView.poolsOutPlace). It is never a podium nor a best place, and it sorts after every known place.
 */
export const OPEN_PLACE = 512
export const isOpenPlace = (placeFrom: number, placeTo: number | null | undefined) => (placeTo ?? placeFrom) >= OPEN_PLACE && (placeTo ?? placeFrom) > placeFrom

export function rewardOf(placeFrom: number, placeTo: number = placeFrom): { tier: 'trophy' | 'medal' | 'top'; label: string } {
  if (placeFrom === 1) return { tier: 'trophy', label: '1' }
  if (placeFrom <= 3 && placeTo === placeFrom) return { tier: 'medal', label: String(placeFrom) }
  // 512 closes an open range (out in the pools, place unknown): « 9+ ».
  return { tier: 'top', label: placeTo >= 512 && placeTo > placeFrom ? `${placeFrom}+` : placeTo > placeFrom ? `${placeFrom}-${placeTo}` : String(placeFrom) }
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
