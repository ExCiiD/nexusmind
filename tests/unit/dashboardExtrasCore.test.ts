import { describe, it, expect, vi } from 'vitest'
import { nextScrimAvailability, weeklyReviewStreak } from '../../src/lib/dashboardExtrasCore'
import { loadMistakesFromSync, loadReviewStreakFromSync } from '../../src/lib/dashboardExtrasData'
import type { CalendarEvent } from '../../src/lib/calendar'

const NOW = Date.UTC(2026, 11, 1, 12) // Tuesday 1 Dec 2026, 12:00 UTC

function event(over: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'e1', groupId: 'g1', kind: 'scrim', title: 'vs Kryptos',
    startsAt: '2026-12-02T20:00:00.000Z', endsAt: '2026-12-02T22:00:00.000Z',
    notes: null, linkedScrimId: null, attendeeScope: 'all_players', attendeeUserIds: [], responses: [],
    match: { scrimId: 's1', kind: 'scrim', opponentName: 'Kryptos', opponentKey: null, boFormat: 'bo3', status: 'planned' } as never,
    createdBy: null, createdAt: '', updatedAt: '', ...over,
  }
}
const roster = ['a', 'b', 'c', 'd', 'e'].map((u, i) => ({ userId: u, displayName: u.toUpperCase(), role: ['top', 'jungle', 'mid', 'adc', 'support'][i], status: 'starter' }))
const rule = (userId: string, weekday = 3, startTime = '19:00', endTime = '23:00') => ({ id: userId, groupId: 'g1', userId, weekday, startTime, endTime })

describe('nextScrimAvailability', () => {
  it('« 4 sur 5 »: free for the slot, a confirmation wins, the one who said nothing is listed', () => {
    const out = nextScrimAvailability({
      events: [event({ responses: [{ userId: 'd', status: 'confirmed', note: null, respondedAt: '' }] })],
      rules: [rule('a'), rule('b'), rule('c', 3, '20:30', '23:00')],
      exceptions: [],
      roster, members: [], now: NOW, tzOffsetMin: 0,
    })!
    expect(out.event).toMatchObject({ id: 'e1', opponentName: 'Kryptos', boFormat: 'bo3' })
    expect(out.players.map((p) => [p.userId, p.state])).toEqual([['a', 'available'], ['b', 'available'], ['c', 'partial'], ['d', 'available'], ['e', 'unknown']])
    expect(out).toMatchObject({ available: 3, total: 5, fromRoster: true })
    expect(out.players[4]).toMatchObject({ displayName: 'E', role: 'support' })
  })

  it('a decline or a day off makes the player unavailable', () => {
    const out = nextScrimAvailability({
      events: [event({ responses: [{ userId: 'a', status: 'declined', note: 'exam', respondedAt: '' }] })],
      rules: [rule('a'), rule('b')],
      exceptions: [{ id: 'x', groupId: 'g1', userId: 'b', date: '2026-12-02', available: false, startTime: null, endTime: null, note: null }],
      roster, members: [], now: NOW,
    })!
    expect(out.players.slice(0, 2).map((p) => p.state)).toEqual(['unavailable', 'unavailable'])
  })

  it('reads the grid in the viewer time zone (UTC+1: 20:00 UTC is 21:00 local)', () => {
    const out = nextScrimAvailability({ events: [event()], rules: [rule('a', 3, '21:00', '23:30')], exceptions: [], roster, members: [], now: NOW, tzOffsetMin: -60 })!
    expect(out.players[0].state).toBe('available')
  })

  it('the next match only (not a past one, not a meeting); the players who play without a published roster', () => {
    const out = nextScrimAvailability({
      events: [event({ id: 'past', startsAt: '2026-11-30T20:00:00.000Z' }), event({ id: 'meet', kind: 'meeting', startsAt: '2026-12-01T20:00:00.000Z' }), event({ id: 'next' })],
      rules: [], exceptions: [],
      roster: [{ userId: null, displayName: 'Scout', role: 'mid', status: 'starter', scoutingId: 'sc1' }],
      members: [{ userId: 'p1', displayName: 'P1', role: 'player' }, { userId: 'c1', displayName: 'Coach', role: 'coach' }, { userId: 'o1', displayName: 'Owner', role: 'owner', alsoPlays: true }],
      now: NOW,
    })!
    expect(out.event.id).toBe('next')
    expect(out.fromRoster).toBe(false)
    expect(out.players.map((p) => p.userId)).toEqual(['p1', 'o1'])
    expect(nextScrimAvailability({ events: [event({ kind: 'meeting' })], rules: [], exceptions: [], roster, members: [], now: NOW })).toBeNull()
  })
})

describe('weeklyReviewStreak', () => {
  const day = (iso: string) => Date.parse(iso)
  // Weeks (Mondays): 9, 16, 23, 30 Nov 2026. NOW is in the week of 30 Nov.
  const three = (monday: string) => [0, 1, 2].map((d) => day(`${monday}T1${d}:00:00Z`))

  it('counts the full weeks in a row; the current week does not break it while under the bar', () => {
    const s = weeklyReviewStreak([...three('2026-11-09'), ...three('2026-11-16'), ...three('2026-11-23'), day('2026-11-30T10:00:00Z')], { now: NOW })
    expect(s).toEqual({ weeks: 3, minPerWeek: 3, thisWeek: 1, since: '2026-11-09' })
  })

  it('the current week counts once it reaches the bar; a gap ends it; future dates are ignored', () => {
    const s = weeklyReviewStreak([...three('2026-11-09'), ...three('2026-11-23'), ...three('2026-11-30'), day('2027-01-01T00:00:00Z')], { now: NOW })
    expect(s).toMatchObject({ weeks: 2, since: '2026-11-23', thisWeek: 3 })
    expect(weeklyReviewStreak([], { now: NOW })).toEqual({ weeks: 0, minPerWeek: 3, thisWeek: 0, since: null })
  })
})

describe('sync_records reads (web): always filtered on the user id', () => {
  function sbWith(tables: Record<string, unknown[]>) {
    const eqs: Array<[string, unknown]> = []
    const from = vi.fn(() => {
      let table = ''
      const c: Record<string, unknown> = {}
      c.select = vi.fn(() => c)
      c.eq = vi.fn((col: string, v: unknown) => { eqs.push([col, v]); if (col === 'table_name') table = String(v); return c })
      c.in = vi.fn(() => c)
      c.range = vi.fn(() => Promise.resolve({ data: tables[table] ?? [], error: null }))
      return c
    })
    return { sb: { from } as never, eqs }
  }

  it('builds the mistakes per synced game, own rows only', async () => {
    const { sb, eqs } = sbWith({
      Game: [{ id: 'g1', matchId: 'EUW1_1' }, { id: 'g2', matchId: 'EUW1_2' }],
      Mistake: [{ gameId: 'g1', tagId: 't1' }, { gameId: 'g1', tagId: 't1' }, { gameId: 'g1', tagId: 'gone' }],
      MistakeTag: [{ id: 't1', slug: 'death-no-vision', label: 'Mort sans vision' }],
    })
    expect(await loadMistakesFromSync(sb, 'u1', ['EUW1_1', 'EUW1_2'])).toEqual([
      { matchId: 'EUW1_1', mistakes: [{ tagSlug: 'death-no-vision', label: 'Mort sans vision' }, { tagSlug: 'death-no-vision', label: 'Mort sans vision' }] },
      { matchId: 'EUW1_2', mistakes: [] },
    ])
    expect(eqs.filter(([c]) => c === 'user_id').every(([, v]) => v === 'u1')).toBe(true)
    expect(eqs.filter(([c]) => c === 'user_id')).toHaveLength(3)
  })

  it('the streak takes the first trace of each game (action or written review)', async () => {
    const { sb } = sbWith({
      Game: [{ id: 'g1', reviewActionAt: '2026-11-23T10:00:00Z' }, { id: 'g2', reviewActionAt: null }, { id: 'g3', reviewActionAt: '2026-11-24T10:00:00Z' }],
      Review: [{ gameId: 'g2', createdAt: '2026-11-25T10:00:00Z' }, { gameId: 'g1', createdAt: '2026-11-30T10:00:00Z' }],
    })
    expect(await loadReviewStreakFromSync(sb, 'u1', NOW)).toMatchObject({ weeks: 1, since: '2026-11-23', thisWeek: 0 })
  })
})
