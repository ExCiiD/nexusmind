import { describe, it, expect } from 'vitest'
import {
  BRACKET_SIZES, afterPools, boForStage, bracketSizeFor, byeCount, cleanBoByPhase, firstStage, lowerEliminations, isValidStage, lowerRoundMatches, lowerRounds, nextStage, rewardOf, rewardOpacity,
  seriesResult, stageName, upperRounds, type BracketConfig, type Next, type Outcome, type Stage,
} from '../../src/lib/bracketCore'

const cfg = (format: 'single' | 'double', size: BracketConfig['size'], extra: Partial<BracketConfig> = {}): BracketConfig =>
  ({ format, size, grandFinalReset: false, thirdPlaceMatch: false, ...extra })

/** Plays a team's results from the bracket's first match: the stages met, then how it ended. */
function run(c: BracketConfig, outcomes: Outcome[]): { stages: Stage[]; end: Next } {
  let stage = firstStage(c)
  const stages: Stage[] = [stage]
  for (let i = 0; i < outcomes.length; i++) {
    const n = nextStage(c, stage, outcomes[i])
    if (n.kind !== 'match') {
      if (i !== outcomes.length - 1) throw new Error('ended early')
      return { stages, end: n }
    }
    stage = n.stage
    stages.push(stage)
  }
  throw new Error('not ended')
}

describe('double elimination, the user example (8 teams)', () => {
  const de8 = cfg('double', 8)
  it('has 3 upper rounds and 4 lower rounds (Tour 1, quarters, semi, final)', () => {
    expect(upperRounds(8)).toBe(3)
    expect(lowerRounds(8)).toBe(4)
    expect([1, 2, 3, 4].map((j) => lowerRoundMatches(8, j))).toEqual([2, 2, 1, 1])
    expect(stageName(de8, { phase: 'lower', roundFromEnd: 3 })).toEqual({ phase: 'lower', round: { tour: 1 } })
    expect(stageName(de8, { phase: 'lower', roundFromEnd: 2 })).toEqual({ phase: 'lower', round: 'quarter' })
    expect(stageName(de8, firstStage(de8))).toEqual({ phase: 'upper', round: 'quarter' })
  })

  it('a loss in the upper semi drops to the lower quarters, in the upper final to the lower final', () => {
    expect(nextStage(de8, { phase: 'upper', roundFromEnd: 1 }, 'loss')).toEqual({ kind: 'match', stage: { phase: 'lower', roundFromEnd: 2 } })
    expect(nextStage(de8, { phase: 'upper', roundFromEnd: 0 }, 'loss')).toEqual({ kind: 'match', stage: { phase: 'lower', roundFromEnd: 0 } })
    expect(nextStage(de8, { phase: 'upper', roundFromEnd: 2 }, 'loss')).toEqual({ kind: 'match', stage: { phase: 'lower', roundFromEnd: 3 } })
  })

  it('places every team of the image', () => {
    // BLG: quarters, semi, final, grand final, all won.
    expect(run(de8, ['win', 'win', 'win', 'win']).end).toEqual({ kind: 'champion' })
    // JDG: upper quarters W, semi W, final L → lower final W → grand final L.
    const jdg = run(de8, ['win', 'win', 'loss', 'win', 'loss'])
    expect(jdg.stages.map((s) => s.phase)).toEqual(['upper', 'upper', 'upper', 'lower', 'grand_final'])
    expect(jdg.end).toEqual({ kind: 'out', placeFrom: 2, placeTo: 2 })
    // Weibo: upper quarters W, semi L → lower quarters W, semi W, final L → 3rd.
    expect(run(de8, ['win', 'loss', 'win', 'win', 'loss']).end).toEqual({ kind: 'out', placeFrom: 3, placeTo: 3 })
    // Anyone's Legend: upper quarters W, semi L → lower quarters W, semi L → 4th.
    expect(run(de8, ['win', 'loss', 'win', 'loss']).end).toEqual({ kind: 'out', placeFrom: 4, placeTo: 4 })
    // Top Esports: upper quarters L → Tour 1 W → lower quarters L → 5-6.
    expect(run(de8, ['loss', 'win', 'loss']).end).toEqual({ kind: 'out', placeFrom: 5, placeTo: 6 })
    // Xi'an WE: upper quarters L → Tour 1 L → 7-8.
    expect(run(de8, ['loss', 'loss']).end).toEqual({ kind: 'out', placeFrom: 7, placeTo: 8 })
  })

  it('plays the grand final again when the lower-bracket team wins it and the tournament has a reset (P4)', () => {
    const reset = cfg('double', 8, { grandFinalReset: true })
    const fromLower: Stage = { phase: 'grand_final', fromLower: true, reset: false }
    expect(nextStage(reset, fromLower, 'win')).toEqual({ kind: 'match', stage: { phase: 'grand_final', fromLower: true, reset: true } })
    expect(nextStage(reset, fromLower, 'loss')).toEqual({ kind: 'out', placeFrom: 2, placeTo: 2 })
    const fromUpper: Stage = { phase: 'grand_final', fromLower: false, reset: false }
    expect(nextStage(reset, fromUpper, 'win')).toEqual({ kind: 'champion' })
    expect(nextStage(reset, fromUpper, 'loss')).toEqual({ kind: 'match', stage: { phase: 'grand_final', fromLower: false, reset: true } })
    expect(nextStage(reset, { phase: 'grand_final', fromLower: false, reset: true }, 'loss')).toEqual({ kind: 'out', placeFrom: 2, placeTo: 2 })
    // Without the option, no reset.
    expect(nextStage(de8, fromLower, 'win')).toEqual({ kind: 'champion' })
  })
})

describe('double elimination, every size', () => {
  it('places all N teams exactly once, from 1 to N, whatever the path', () => {
    for (const size of BRACKET_SIZES) {
      const c = cfg('double', size)
      const placed: number[] = []
      // Every path: a sequence of outcomes, explored depth-first.
      const walk = (stage: Stage) => {
        for (const o of ['win', 'loss'] as const) {
          const n = nextStage(c, stage, o)
          if (n.kind === 'match') walk(n.stage)
          else if (n.kind === 'champion') placed.push(1)
          else placed.push(n.placeFrom)
        }
      }
      walk(firstStage(c))
      // The places reached cover 1..N without a gap (shared places count once).
      const distinct = [...new Set(placed)].sort((a, b) => a - b)
      expect(distinct[0]).toBe(1)
      expect(distinct.at(-1)).toBeLessThanOrEqual(size)
      // Lower round eliminations add up to N − 2 (everyone but the two finalists).
      let eliminated = 0
      for (let j = 1; j <= lowerRounds(size); j++) eliminated += lowerRoundMatches(size, j)
      expect(eliminated).toBe(size - 2)
    }
  })

  it('16 teams: the lower bracket places 13-16, 9-12, 7-8, 5-6, 4, 3', () => {
    const c = cfg('double', 16)
    const places = [5, 4, 3, 2, 1, 0].map((e) => nextStage(c, { phase: 'lower', roundFromEnd: e }, 'loss'))
    expect(places).toEqual([
      { kind: 'out', placeFrom: 13, placeTo: 16 }, { kind: 'out', placeFrom: 9, placeTo: 12 }, { kind: 'out', placeFrom: 7, placeTo: 8 },
      { kind: 'out', placeFrom: 5, placeTo: 6 }, { kind: 'out', placeFrom: 4, placeTo: 4 }, { kind: 'out', placeFrom: 3, placeTo: 3 },
    ])
  })

  it('4 teams: upper semi loss → lower round 1, upper final loss → lower final', () => {
    const c = cfg('double', 4)
    expect(nextStage(c, firstStage(c), 'loss')).toEqual({ kind: 'match', stage: { phase: 'lower', roundFromEnd: 1 } })
    expect(nextStage(c, { phase: 'upper', roundFromEnd: 0 }, 'loss')).toEqual({ kind: 'match', stage: { phase: 'lower', roundFromEnd: 0 } })
    expect(nextStage(c, { phase: 'lower', roundFromEnd: 1 }, 'loss')).toEqual({ kind: 'out', placeFrom: 4, placeTo: 4 })
  })
})

describe('single elimination', () => {
  it('a loss in round e places 2^e + 1 to 2^(e+1)', () => {
    const c = cfg('single', 64)
    expect(stageName(c, firstStage(c))).toEqual({ phase: 'single', round: 'thirty_second' })
    expect(run(c, ['win', 'win', 'win', 'win', 'win', 'win']).end).toEqual({ kind: 'champion' })
    expect(run(c, ['win', 'win', 'win', 'win', 'loss']).end).toEqual({ kind: 'out', placeFrom: 3, placeTo: 4 })
    expect(run(c, ['win', 'win', 'loss']).end).toEqual({ kind: 'out', placeFrom: 9, placeTo: 16 })
    expect(run(c, ['loss']).end).toEqual({ kind: 'out', placeFrom: 33, placeTo: 64 })
  })

  it('plays for third place after a semi when the tournament has that match (P5)', () => {
    const c = cfg('single', 8, { thirdPlaceMatch: true })
    expect(nextStage(c, { phase: 'single', roundFromEnd: 1 }, 'loss')).toEqual({ kind: 'match', stage: { phase: 'third_place' } })
    expect(nextStage(c, { phase: 'third_place' }, 'win')).toEqual({ kind: 'out', placeFrom: 3, placeTo: 3 })
    expect(nextStage(c, { phase: 'third_place' }, 'loss')).toEqual({ kind: 'out', placeFrom: 4, placeTo: 4 })
  })
})

describe('pools, checks and rewards', () => {
  it('pools lead to the first bracket match, or out in the pools (P10)', () => {
    const c = cfg('double', 8)
    expect(afterPools(c, true)).toEqual({ kind: 'match', stage: { phase: 'upper', roundFromEnd: 2 } })
    expect(afterPools(c, false)).toEqual({ kind: 'eliminated_in_pools' })
    expect(() => nextStage(c, { phase: 'pool', pool: 'A' }, 'win')).toThrow('INVALID_STAGE')
  })

  it('refuses a stage that does not exist in that bracket', () => {
    expect(isValidStage(cfg('single', 8), { phase: 'lower', roundFromEnd: 0 })).toBe(false)
    expect(isValidStage(cfg('double', 8), { phase: 'upper', roundFromEnd: 3 })).toBe(false)
    expect(isValidStage(cfg('double', 8), { phase: 'grand_final', fromLower: true, reset: true })).toBe(false)
    expect(isValidStage(cfg('single', 8), { phase: 'third_place' })).toBe(false)
    expect(() => nextStage(cfg('double', 8), { phase: 'lower', roundFromEnd: 4 }, 'win')).toThrow('INVALID_STAGE')
  })

  it("a series' result, as the server counts it", () => {
    expect(seriesResult('bo3', 2, 1)).toBe('win')
    expect(seriesResult('bo3', 0, 2)).toBe('loss')
    expect(seriesResult('bo3', 1, 1)).toBe('undetermined')
    expect(seriesResult('bo1', 2, 0)).toBe('ambiguous')
    expect(seriesResult('bo5', 3, 2)).toBe('win')
  })

  it('rewards: trophy, medals, « Top x », and the sub opacity', () => {
    expect(rewardOf(1)).toEqual({ tier: 'trophy', label: '1' })
    expect(rewardOf(3)).toEqual({ tier: 'medal', label: '3' })
    expect(rewardOf(3, 4)).toEqual({ tier: 'top', label: '3-4' })
    expect(rewardOf(5, 6)).toEqual({ tier: 'top', label: '5-6' })
    // 30 % + 70 % × played / total: 100 % only with every game.
    expect(rewardOpacity(5, 5)).toBe(1)
    expect(rewardOpacity(4, 5)).toBe(0.86)
    expect(rewardOpacity(1, 10)).toBe(0.37)
    expect(rewardOpacity(0, 10)).toBe(0.3)
    expect(rewardOpacity(3, 0)).toBe(1)
    // A league finished 4th reads « Top 4 ».
    expect(rewardOf(4)).toEqual({ tier: 'top', label: '4' })
  })
})

// ── Tournois v2: odd team counts (byes) and one format per phase ────────────────────────────────────────────────────

/** Every place reached by every path of a bracket (champion = 1), each path's end once. */
function allEnds(c: BracketConfig, start: Stage = firstStage(c)): Array<[number, number]> {
  const ends: Array<[number, number]> = []
  const walk = (stage: Stage) => {
    for (const o of ['win', 'loss'] as const) {
      const n = nextStage(c, stage, o)
      if (n.kind === 'match') walk(n.stage)
      else if (n.kind === 'champion') ends.push([1, 1])
      else ends.push([n.placeFrom, n.placeTo])
    }
  }
  walk(start)
  return ends
}

describe('any team count (byes)', () => {
  it('derives the bracket: the power of 2 at or above the teams', () => {
    expect([2, 3, 4, 5, 7, 8, 9, 17, 100, 128].map(bracketSizeFor)).toEqual([2, 4, 4, 8, 8, 8, 16, 32, 128, 128])
    expect(bracketSizeFor(1)).toBe(2)
    expect(bracketSizeFor(500)).toBe(128)
    expect(byeCount(cfg('single', 8, { teamCount: 5 }))).toBe(3)
    expect(byeCount(cfg('single', 8))).toBe(0)
    // A count the size does not fit reads as a full bracket.
    expect(byeCount(cfg('single', 16, { teamCount: 5 }))).toBe(0)
  })

  it('a team with a bye starts in round 2', () => {
    const c = cfg('double', 8, { teamCount: 6 })
    expect(firstStage(c)).toEqual({ phase: 'upper', roundFromEnd: 2 })
    expect(firstStage(c, { bye: true })).toEqual({ phase: 'upper', roundFromEnd: 1 })
    // No bye in a full bracket, whatever is asked.
    expect(firstStage(cfg('single', 8), { bye: true })).toEqual({ phase: 'single', roundFromEnd: 2 })
  })

  it('single elimination, 6 teams: quarters losers are 5-6, not 5-8', () => {
    const c = cfg('single', 8, { teamCount: 6 })
    expect(nextStage(c, { phase: 'single', roundFromEnd: 2 }, 'loss')).toEqual({ kind: 'out', placeFrom: 5, placeTo: 6 })
    expect(nextStage(c, { phase: 'single', roundFromEnd: 1 }, 'loss')).toEqual({ kind: 'out', placeFrom: 3, placeTo: 4 })
    const five = cfg('single', 8, { teamCount: 5 })
    expect(nextStage(five, { phase: 'single', roundFromEnd: 2 }, 'loss')).toEqual({ kind: 'out', placeFrom: 5, placeTo: 5 })
  })

  it('double elimination, 6 teams: lower eliminations 0, 2, 1, 1 → places 5-6, 4, 3', () => {
    const c = cfg('double', 8, { teamCount: 6 })
    expect(lowerEliminations(c)).toEqual([0, 2, 1, 1])
    expect(nextStage(c, { phase: 'lower', roundFromEnd: 2 }, 'loss')).toEqual({ kind: 'out', placeFrom: 5, placeTo: 6 })
    expect(nextStage(c, { phase: 'lower', roundFromEnd: 1 }, 'loss')).toEqual({ kind: 'out', placeFrom: 4, placeTo: 4 })
    expect(nextStage(c, { phase: 'lower', roundFromEnd: 0 }, 'loss')).toEqual({ kind: 'out', placeFrom: 3, placeTo: 3 })
  })

  it('a full bracket keeps the Lot 26 places (lower eliminations = its matches)', () => {
    for (const size of BRACKET_SIZES) {
      const full = lowerEliminations(cfg('double', size))
      expect(full).toEqual(Array.from({ length: lowerRounds(size) }, (_, i) => lowerRoundMatches(size, i + 1)))
    }
  })

  it('every odd or uneven count: the eliminations add up to teams − 2, and no place is beyond the teams', () => {
    for (let n = 3; n <= 128; n++) {
      const size = bracketSizeFor(n)
      const d = cfg('double', size, { teamCount: n })
      if (size >= 4) expect(lowerEliminations(d).reduce((a, x) => a + x, 0)).toBe(n - 2)
      for (const format of ['single', 'double'] as const) {
        const c = cfg(format, size, { teamCount: n })
        for (const start of [firstStage(c), firstStage(c, { bye: true })]) {
          for (const [from, to] of allEnds(c, start)) {
            expect(from).toBeGreaterThanOrEqual(1)
            expect(to).toBeLessThanOrEqual(n)
            expect(to).toBeGreaterThanOrEqual(from)
          }
        }
      }
    }
  })

  it('2 teams: one final, in single or « double » elimination', () => {
    for (const format of ['single', 'double'] as const) {
      const c = cfg(format, 2, { teamCount: 2 })
      expect(firstStage(c)).toEqual({ phase: format === 'double' ? 'upper' : 'single', roundFromEnd: 0 })
      expect(nextStage(c, firstStage(c), 'win')).toEqual({ kind: 'champion' })
      expect(nextStage(c, firstStage(c), 'loss')).toEqual({ kind: 'out', placeFrom: 2, placeTo: 2 })
    }
    expect(isValidStage(cfg('double', 2), { phase: 'grand_final', fromLower: false, reset: false })).toBe(false)
  })
})

describe('one format per phase', () => {
  const map = { pool: 'bo1', bracket: 'bo3', final: 'bo5' } as const
  it('pools BO1, play-offs BO3, final BO5 (the user example)', () => {
    expect(boForStage(map, { phase: 'pool' }, 'bo3')).toBe('bo1')
    expect(boForStage(map, { phase: 'single', roundFromEnd: 2 }, 'bo1')).toBe('bo3')
    expect(boForStage(map, { phase: 'single', roundFromEnd: 1 }, 'bo1')).toBe('bo3')
    expect(boForStage(map, { phase: 'single', roundFromEnd: 0 }, 'bo1')).toBe('bo5')
    expect(boForStage(map, { phase: 'upper', roundFromEnd: 0 }, 'bo1')).toBe('bo5')
    // The lower bracket's final is not the final.
    expect(boForStage(map, { phase: 'lower', roundFromEnd: 0 }, 'bo1')).toBe('bo3')
    expect(boForStage(map, { phase: 'grand_final', fromLower: false, reset: false }, 'bo1')).toBe('bo5')
    expect(boForStage(map, { phase: 'third_place' }, 'bo1')).toBe('bo3')
  })
  it('the more precise phase wins, then falls back to bracket, then to the default', () => {
    const m = { semi: 'bo5', grand_final: 'bo5', third_place: 'bo1' } as const
    expect(boForStage(m, { phase: 'single', roundFromEnd: 1 }, 'bo3')).toBe('bo5')
    expect(boForStage(m, { phase: 'third_place' }, 'bo3')).toBe('bo1')
    expect(boForStage(m, { phase: 'single', roundFromEnd: 0 }, 'bo3')).toBe('bo3')
    expect(boForStage(null, { phase: 'pool' }, 'bo1')).toBe('bo1')
    expect(boForStage({}, null, 'bo5')).toBe('bo5')
    expect(boForStage({ semi: 'bo1' }, { phase: 'third_place' }, 'bo3')).toBe('bo1')
  })
  it('a stored map is cleaned (unknown phases and formats dropped)', () => {
    expect(cleanBoByPhase({ pool: 'bo1', quarter: 'bo3', final: 'bo7', bracket: 'bo5' })).toEqual({ pool: 'bo1', bracket: 'bo5' })
    expect(cleanBoByPhase(['bo1'])).toBeNull()
    expect(cleanBoByPhase('bo1')).toBeNull()
    expect(cleanBoByPhase({})).toBeNull()
  })
})
