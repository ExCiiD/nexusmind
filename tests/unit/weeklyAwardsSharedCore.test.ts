import { describe, it, expect } from 'vitest'
import {
  READINGS_BATCH,
  fallbackRoster,
  isSharedUnavailable,
  livePayload,
  liveRaceOf,
  parseLiveRaces,
  parseSharedReadings,
  parseSharedRoster,
  parseSharedWeeks,
  readingBatches,
  sharedPayload,
  sharedWeekOf,
} from '../../src/lib/weeklyAwardsSharedCore'

const P = (c: string) => c.repeat(30)
const A = P('a')
const B = P('b')
const C = P('c')

describe('the group roster', () => {
  it("reads weekly_awards_roster's answer, bad entries left out", () => {
    expect(parseSharedRoster({ players: [{ puuid: A, platform: 'EUW1' }, { puuid: B, platform: null }, { puuid: A }, { puuid: 'short' }, { puuid: C, platform: 'bad platform!' }], missing: 0 }))
      .toEqual({ players: [{ puuid: A, platform: 'EUW1' }, { puuid: B, platform: null }, { puuid: C, platform: null }], missing: 0 })
    expect(parseSharedRoster({ players: [], missing: '2' })).toEqual({ players: [], missing: 2 })
    expect(parseSharedRoster({ players: [] })).toBeNull()
    expect(parseSharedRoster({ missing: 0 })).toBeNull()
    expect(parseSharedRoster(null)).toBeNull()
  })

  it('without the server function: the members who play and the team guests, unverified ones missing', () => {
    const roster = fallbackRoster(
      [
        { role: 'owner', also_plays: true, puuid: A, puuid_status: 'verified' },
        { role: 'player', puuid: B, puuid_status: 'verified' },
        { role: 'player', puuid: null, puuid_status: 'not_found' },
        { role: 'coach', puuid: C, puuid_status: 'verified' },
        { role: 'owner', also_plays: false, puuid: P('d'), puuid_status: 'verified' },
      ],
      [
        { puuid: P('e'), puuidStatus: 'verified', platform: 'KR' },
        { puuid: P('f'), puuidStatus: 'verified', platform: 'EUW1', mergedUserId: 'u1' },
        { puuid: null, puuidStatus: null, platform: 'EUW1' },
      ],
    )
    expect(roster).toEqual({ players: [{ puuid: P('e'), platform: 'KR' }, { puuid: A, platform: null }, { puuid: B, platform: null }], missing: 2 })
  })
})

describe('the shared results', () => {
  const row = (kind: string, week: string, rule = 3, winner: string | null = A) => ({
    kind, week_key: week, winner_puuid: winner, value: winner ? '61.2' : null, games: winner ? 4 : null,
    race: winner ? [{ puuid: winner, value: 61.2, games: 4 }, { puuid: 'bad', value: 1, games: 1 }] : [], roster_puuids: [A, B], rule_version: rule,
  })

  it('reads the rows, unreadable ones left out', () => {
    const rows = parseSharedWeeks([row('mvp', '2026-11-23'), row('nope', '2026-11-23'), { kind: 'mvp' }, null])
    expect(rows).toEqual([{ kind: 'mvp', weekKey: '2026-11-23', winnerPuuid: A, value: 61.2, games: 4, race: [{ puuid: A, value: 61.2, games: 4 }], roster: [A, B], ruleVersion: 3 }])
    expect(parseSharedWeeks('x')).toEqual([])
  })

  it('a week counts once its three awards are there under the current rule', () => {
    const rows = parseSharedWeeks([row('mvp', '2026-11-23'), row('grinder', '2026-11-23', 3, null), row('addicted', '2026-11-23'), row('mvp', '2026-11-16', 2), row('grinder', '2026-11-16', 2), row('addicted', '2026-11-16', 2)])
    expect(Object.keys(sharedWeekOf(rows, '2026-11-23', 3) ?? {})).toEqual(['mvp', 'grinder', 'addicted'])
    // An older rule's result is computed again (it is replaced on the server).
    expect(sharedWeekOf(rows, '2026-11-16', 3)).toBeNull()
    expect(sharedWeekOf(rows.slice(0, 2), '2026-11-23', 3)).toBeNull()
  })

  it('sends the winners and rankings by puuid', () => {
    const puuids: Record<string, string> = { m1: A, m2: B }
    const payload = sharedPayload(
      { mvp: [{ memberId: 'm1', value: 61.2, games: 4 }, { memberId: 'gone', value: 50, games: 3 }], grinder: [{ memberId: 'm2', value: -10, games: 5 }], addicted: [] },
      { mvp: { memberId: 'm1', value: 61.2, games: 4 }, grinder: { memberId: null, value: null, games: null }, addicted: { memberId: null, value: null, games: null } },
      (id) => puuids[id],
    )
    expect(payload).toEqual([
      { kind: 'mvp', winner_puuid: A, value: 61.2, games: 4, race: [{ puuid: A, value: 61.2, games: 4 }] },
      { kind: 'grinder', winner_puuid: null, value: null, games: null, race: [{ puuid: B, value: -10, games: 5 }] },
      { kind: 'addicted', winner_puuid: null, value: null, games: null, race: [] },
    ])
  })
})

describe('the shared readings', () => {
  it('reads the rows, a seen time before the taken time raised to it', () => {
    expect(parseSharedReadings([
      { puuid: A, ladder: 1450, wins: 30, losses: 20, taken_at: '2026-11-20T10:00:00Z', seen_at: '2026-11-20T09:00:00Z' },
      { puuid: A, ladder: 'x', wins: 30, losses: 20, taken_at: '2026-11-20T10:00:00Z', seen_at: '2026-11-20T11:00:00Z' },
      { puuid: B, ladder: 1, wins: 1, losses: 1, taken_at: 'never', seen_at: '2026-11-20T11:00:00Z' },
    ])).toEqual([{ puuid: A, ladder: 1450, wins: 30, losses: 20, takenAt: Date.parse('2026-11-20T10:00:00Z'), seenAt: Date.parse('2026-11-20T10:00:00Z') }])
  })

  it("sends the roster's players only, in batches the server accepts", () => {
    const at = new Date('2026-11-20T10:00:00Z')
    const rows = Array.from({ length: READINGS_BATCH + 5 }, (_, i) => ({ puuid: i === 0 ? C : A, ladder: i, wins: i, losses: 0, takenAt: at, seenAt: at }))
    const batches = readingBatches(rows, new Set([A, B]))
    expect(batches.map((b) => b.length)).toEqual([READINGS_BATCH, 4])
    expect(batches[0][0]).toEqual({ puuid: A, ladder: 1, wins: 1, losses: 0, taken_at: at.toISOString(), seen_at: at.toISOString() })
  })
})

describe('server not ready', () => {
  it('a missing function or table keeps the local computation, other errors do not', () => {
    expect(isSharedUnavailable({ code: 'PGRST202', message: 'Could not find the function public.weekly_awards_roster' })).toBe(true)
    expect(isSharedUnavailable({ code: '42P01', message: 'relation "public.group_weekly_awards" does not exist' })).toBe(true)
    expect(isSharedUnavailable({ code: 'PGRST205' })).toBe(true)
    expect(isSharedUnavailable({ code: '42501', message: 'NOT_A_MEMBER' })).toBe(false)
    expect(isSharedUnavailable(new Error('fetch failed'))).toBe(false)
  })
})

describe('06/12: the live race', () => {
  it('sends each ranking by puuid, members without one left out', () => {
    const puuidOf = (id: string) => ({ ma: A, mb: B } as Record<string, string>)[id]
    expect(livePayload({ mvp: [{ memberId: 'ma', value: 72.4, games: 3 }, { memberId: 'mx', value: 70, games: 3 }], grinder: [{ memberId: 'mb', value: 12, games: 4 }], addicted: [] }, puuidOf))
      .toEqual({ mvp: [{ puuid: A, value: 72.4, games: 3 }], grinder: [{ puuid: B, value: 12, games: 4 }], addicted: [] })
  })

  it('reads the rows (or the RPC answer), and shows only a row of this rule or newer', () => {
    const row = { week_key: '2026-11-16', race: { mvp: [{ puuid: A, value: '80.5', games: 3 }, { puuid: 'bad', value: 1, games: 1 }], grinder: [] }, roster_puuids: [A, B], rule_version: 4, computed_at: '2026-11-19T14:00:00Z' }
    const one = parseLiveRaces(row)
    expect(one).toEqual([{ weekKey: '2026-11-16', race: { mvp: [{ puuid: A, value: 80.5, games: 3 }], grinder: [], addicted: [] }, roster: [A, B], ruleVersion: 4, computedAt: Date.parse('2026-11-19T14:00:00Z') }])
    expect(parseLiveRaces([row, { ...row, computed_at: 'x' }, { ...row, race: [] }, null])).toHaveLength(1)
    expect(liveRaceOf(one, '2026-11-16', 4)).toBe(one[0])
    expect(liveRaceOf(one, '2026-11-16', 5)).toBeNull()
    expect(liveRaceOf(one, '2026-11-09', 4)).toBeNull()
  })
})
