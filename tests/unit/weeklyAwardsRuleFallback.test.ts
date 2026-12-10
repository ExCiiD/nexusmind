/**
 * Counter-audit N1 (10/12): production refuses MVP rule 4 (private.weekly_awards_rule_max() = 3 until
 * 20261206200000_group_live_awards). The finished weeks are then shared under rule 3 (computed with rule 3's games and
 * score), and rule 4 is tried again later; the server replaces an older rule's week, so the group moves to rule 4 once
 * the migration lands, whichever comes first.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({ ruleMax: 3, submitted: [] as number[] }))

vi.mock('../../electron/main/cloud/supabase', () => {
  const sb = {
    from: () => { const q: any = {}; for (const m of ['select', 'eq', 'in', 'gte', 'limit']) q[m] = () => q; q.then = (r: (v: unknown) => void) => r({ data: [], error: null }); return q },
    rpc: async (fn: string, args: { p_rule?: number; p_week?: string }) => {
      if (fn !== 'submit_weekly_awards') return { data: [], error: null }
      if ((args.p_rule ?? 0) > h.ruleMax) return { data: null, error: { code: '22023', message: 'BAD_RULE' } }
      h.submitted.push(args.p_rule!)
      return {
        data: ['mvp', 'grinder', 'addicted'].map((kind) => ({ kind, week_key: args.p_week, winner_puuid: null, value: null, games: 0, race: [], roster_puuids: ['p'], rule_version: args.p_rule })),
        error: null,
      }
    },
  }
  return { getSupabase: () => sb, getSessionUserId: async () => 'user-1' }
})
vi.mock('../../src/lib/guestDetectData', () => ({ listTeamGuests: async () => [] }))

import { resetSharedAwardsForTests, sharedAvailable, sharedWeekRule, submitSharedWeek } from '../../electron/main/cloud/weeklyAwardsShared'
import { MVP_RULE_FALLBACK, MVP_RULE_VERSION, mvpRule3Games, mvpTeamGames, rawFromPercentile, resultPercentile } from '../../src/lib/weeklyAwardsCore'
import { isBadRule, sharedWeekOf, type SharedWeekRow } from '../../src/lib/weeklyAwardsSharedCore'

beforeEach(() => { resetSharedAwardsForTests(); h.ruleMax = 3; h.submitted = [] })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('the server refuses rule 4: weeks shared under rule 3, rule 4 tried again later', () => {
  it('a refusal is not an outage: the weeks stay on, the rule drops to 3, then 4 is tried again after 6 h', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'))
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(sharedWeekRule()).toBe(MVP_RULE_VERSION)
    expect(await submitSharedWeek('g', '2026-11-30', ['p'], MVP_RULE_VERSION, [])).toBe('bad_rule')
    expect(sharedAvailable('weeks')).toBe(true)
    expect(sharedWeekRule()).toBe(MVP_RULE_FALLBACK)
    const rows = await submitSharedWeek('g', '2026-11-30', ['p'], sharedWeekRule(), [])
    expect(Array.isArray(rows) && rows.every((r) => r.ruleVersion === 3)).toBe(true)
    expect(h.submitted).toEqual([3])
    expect(warn).not.toHaveBeenCalled()

    // The migration lands; 6 h later rule 4 is tried again and taken.
    h.ruleMax = 4
    vi.setSystemTime(new Date('2026-12-10T16:00:01Z'))
    expect(sharedWeekRule()).toBe(MVP_RULE_VERSION)
    const again = await submitSharedWeek('g', '2026-11-30', ['p'], sharedWeekRule(), [])
    expect(Array.isArray(again) && again[0].ruleVersion).toBe(4)
  })

  it('a week stored under rule 3 is read by every app; a rule-4 week too (old and new apps, any order)', () => {
    const row = (rule: number): SharedWeekRow[] => (['mvp', 'grinder', 'addicted'] as const).map((kind) => ({
      kind, weekKey: 'w', winnerPuuid: null, value: null, games: 0, race: [], rosterPuuids: ['p'], ruleVersion: rule,
    }) as unknown as SharedWeekRow)
    expect(sharedWeekOf(row(3), 'w', MVP_RULE_FALLBACK)).not.toBeNull()
    expect(sharedWeekOf(row(3), 'w', MVP_RULE_VERSION)).toBeNull() // rule 4 is computed again once allowed
    expect(sharedWeekOf(row(4), 'w', MVP_RULE_FALLBACK)).not.toBeNull()
  })

  it('only « BAD_RULE » is the refusal', () => {
    expect(isBadRule({ code: '22023', message: 'BAD_RULE' })).toBe(true)
    expect(isBadRule({ code: '22023', message: 'INVALID' })).toBe(false)
    expect(isBadRule({ code: 'PGRST202', message: 'could not find the function' })).toBe(false)
  })
})

describe('rule 3 computed from the stored scores', () => {
  it('the raw lobby score comes back from its percentile', () => {
    for (const win of [true, false]) for (const raw of [20, 35.5, 48, 61.4, 77]) {
      expect(rawFromPercentile(resultPercentile(raw, win), win)).toBeCloseTo(raw, 0)
    }
  })
  it('rule 3: Solo/Duo and Flex played by 3 roster players together, raw score; rule 4: team games, never Solo/Duo', () => {
    const g = (puuid: string, matchId: string, queueId: number, score: number, win = true) => ({ puuid, matchId, queueId, win, score })
    const stored = [
      g('a', 'solo1', 420, 90), g('b', 'solo1', 420, 50), g('c', 'solo1', 420, 50), // a Solo/Duo trio
      g('a', 'flex1', 440, 75), g('b', 'flex1', 440, 75), g('c', 'flex1', 440, 75),
      g('a', 'solo2', 420, 99), // alone: never
    ]
    const r3 = mvpRule3Games(stored)
    expect(r3.map((x) => x.matchId).sort()).toEqual(['flex1', 'flex1', 'flex1', 'solo1', 'solo1', 'solo1'])
    expect(r3.find((x) => x.puuid === 'a' && x.matchId === 'solo1')!.score).toBe(rawFromPercentile(90, true))
    const r4 = mvpTeamGames(stored, [])
    expect(r4.map((x) => x.matchId)).toEqual(['flex1', 'flex1', 'flex1'])
  })
})
