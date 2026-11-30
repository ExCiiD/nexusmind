import { describe, expect, it } from 'vitest'
import { canReadTryouts, canWriteTryouts, groupByStatus, periodFigures, tryoutsErrorKey } from '@/lib/tryoutsView'
import type { TrialCandidate } from '@/lib/trials'

const game = (playedAt: string, win: boolean | null) => ({ guestId: 'g', matchId: playedAt, queueId: 440, playedAt, win, teammates: 3 })

describe('tryouts view', () => {
  it('lets owner, coach and manager write, the analyst only read, a player neither', () => {
    expect(canWriteTryouts('owner')).toBe(true)
    expect(canWriteTryouts('player', ['manager'])).toBe(true)
    expect(canWriteTryouts('analyst')).toBe(false)
    expect(canReadTryouts('analyst')).toBe(true)
    expect(canReadTryouts('player')).toBe(false)
  })
  it('groups by status', () => {
    const c = (id: string, status: TrialCandidate['status']) => ({ id, status, periodStart: null, createdAt: '2026-11-01' }) as TrialCandidate
    const g = groupByStatus([c('a', 'kept'), c('b', 'trialing'), c('c', 'trialing')])
    expect(g.trialing.map((x) => x.id).sort()).toEqual(['b', 'c'])
    expect(g.kept).toHaveLength(1)
  })
  it('counts the games of the period only', () => {
    const f = periodFigures({ games: [game('2026-11-20T10:00:00Z', true), game('2026-12-01T10:00:00Z', false), game('2026-12-03T10:00:00Z', true)], periodStart: '2026-11-25', periodEnd: '2026-12-02' })
    expect(f.games).toHaveLength(1)
    expect(f.losses).toBe(1)
    expect(f.winRate).toBe(0)
  })
  it('maps the server codes to keys', () => {
    expect(tryoutsErrorKey(new Error('INVALID_INPUT:no_tag'))).toBe('tryouts.errors.input_no_tag')
    expect(tryoutsErrorKey(new Error('Error invoking: DUPLICATE'))).toBe('tryouts.errors.DUPLICATE')
    expect(tryoutsErrorKey(new Error('boom'))).toBe('tryouts.errors.generic')
  })
})

import { teammateNames } from '@/lib/tryoutsView'
describe('teammate names', () => {
  it('prefers the roster name, falls back to the name seen in the match, and is empty without details', () => {
    const roster = [{ puuid: 'p1', displayName: 'Kaito' }]
    expect(teammateNames({ teammateList: [{ puuid: 'p1', name: 'OldName' }, { puuid: 'p2', name: 'Vexa' }] }, roster)).toEqual(['Kaito', 'Vexa'])
    expect(teammateNames({ teammateList: null }, roster)).toEqual([])
    expect(teammateNames({}, roster)).toEqual([])
  })
})
