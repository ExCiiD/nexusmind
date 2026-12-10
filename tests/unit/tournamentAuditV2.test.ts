import { describe, expect, it } from 'vitest'
import { finalPlaceLabel, isPoolsOutUnknown, poolsOutPlace } from '../../src/lib/tournamentView'
import { rewardOf } from '../../src/lib/bracketCore'
import { localizeRoundTitle } from '../../src/lib/bracketTextCore'
import { placeLabel, sortCards, type RewardCardData } from '../../src/lib/rewardCard'
import { missingFields } from '../../src/lib/tournamentView'
import { droppedWithoutV2 } from '../../src/lib/tournamentsCore'
import { placeLabel as profilePlaceLabel } from '../../src/components/PlayerProfile/shared'

// Audit pre-v2 (07/12, docs/audits/AUDIT_V2_PRE_RELEASE.md): B1 and the Tournois lines.
const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k)
const tour = (over: Partial<Parameters<typeof finalPlaceLabel>[0]> = {}) => ({ format: 'pools_single' as const, teamCount: 8, finalPlaceFrom: null, finalPlaceTo: null, ...over })

describe('B1: out in the pools without a place', () => {
  it('closes on the places after the bracket, open-ended, and reads back as « Éliminée en poule »', () => {
    expect(poolsOutPlace({ teamCount: 8 })).toEqual({ from: 9, to: 512 })
    expect(poolsOutPlace({ teamCount: null })).toEqual({ from: 2, to: 512 })
    const closed = tour({ finalPlaceFrom: 9, finalPlaceTo: 512 })
    expect(isPoolsOutUnknown(closed)).toBe(true)
    expect(finalPlaceLabel(closed, t)).toBe('tournament.end.poolsOut')
  })
  it('a place given, a champion, a range: their own labels', () => {
    expect(isPoolsOutUnknown(tour({ finalPlaceFrom: 9, finalPlaceTo: 9 }))).toBe(false)
    expect(finalPlaceLabel(tour({ finalPlaceFrom: 9, finalPlaceTo: 9 }), t)).toBe('tournament.end.place{"n":9}')
    expect(finalPlaceLabel(tour({ finalPlaceFrom: 1, finalPlaceTo: 1 }), t)).toBe('tournament.end.champion')
    expect(finalPlaceLabel(tour({ finalPlaceFrom: 5, finalPlaceTo: 8 }), t)).toBe('tournament.end.top{"from":5,"to":8}')
    expect(finalPlaceLabel(tour(), t)).toBeNull()
    // Not a pools format: never « out in the pools ».
    expect(isPoolsOutUnknown({ ...tour({ finalPlaceFrom: 9, finalPlaceTo: 512 }), format: 'single_elim' })).toBe(false)
  })
  it('the trophy rooms show an open range as « 9+ », never « 9-512 »', () => {
    expect(rewardOf(9, 512)).toEqual({ tier: 'top', label: '9+' })
    expect(rewardOf(5, 8)).toEqual({ tier: 'top', label: '5-8' })
  })
})

describe('import review: round names in the app’s language', () => {
  it('the usual English names; anything else stays as the page wrote it', () => {
    expect(localizeRoundTitle('Quarter-finals', t)).toBe('tournament.round.quarter')
    expect(localizeRoundTitle('Semi-finals', t)).toBe('tournament.round.semi')
    expect(localizeRoundTitle('Final', t)).toBe('tournament.round.final')
    expect(localizeRoundTitle('Grand Final', t)).toBe('tournament.stage.grandFinal')
    expect(localizeRoundTitle('GF Round 1', t)).toBe('tournament.stage.grandFinal')
    expect(localizeRoundTitle('Round 3', t)).toBe('tournament.round.tour{"n":3}')
    expect(localizeRoundTitle('WB Round 2', t)).toBe('WB tournament.round.tour{"n":2}')
    expect(localizeRoundTitle('Week 4', t)).toBe('tournament.review.weekN{"n":4}')
    expect(localizeRoundTitle('Arbre Pro · Round 5', t)).toBe('Arbre Pro · Round 5')
    expect(localizeRoundTitle(null, t)).toBeNull()
  })
})

describe('counter-audit N18: out in the pools on production (no team_count)', () => {
  it('the bracket size says how many qualify; never « Top 2+ », sorted after every known place', () => {
    expect(poolsOutPlace({ teamCount: null, bracketSize: 8 })).toEqual({ from: 9, to: 512 })
    const card = (from: number, to: number, on = '2026-12-01') => ({ key: `${from}-${to}`, placeFrom: from, placeTo: to, finishedOn: on }) as RewardCardData
    expect(placeLabel(card(2, 512), t)).toBe('rewards.poolsOut')
    expect(placeLabel(card(5, 8), t)).toBe('rewards.top{"label":"5-8"}')
    expect(sortCards([card(2, 512), card(3, 3), card(9, 16)]).map((c) => c.key)).toEqual(['3-3', '9-16', '2-512'])
    expect(profilePlaceLabel(9, 512, 'fr')).toBe('9e+')
  })
})

describe('counter-audit N19: Tournois v2 fields on a server without them', () => {
  it('a league is not « à compléter : équipes » for a count the server cannot keep', () => {
    const league = { kind: 'oneshot' as const, format: 'league' as const, teamCount: null, bracketSize: null, reminderWeekday: null, gamesPerWeek: null }
    expect(missingFields(league)).toEqual(['teams'])
    expect(missingFields(league, false)).toEqual([])
  })
  it('the fields a save cannot keep are named, for the screen to say so', () => {
    const base = { name: 'x', kind: 'oneshot', startsOn: '2026-12-01', endsOn: '2026-12-02' } as Parameters<typeof droppedWithoutV2>[0]
    expect(droppedWithoutV2({ ...base, format: 'league', teamCount: 6 })).toEqual(['teamCount'])
    expect(droppedWithoutV2({ ...base, format: 'single_elim', teamCount: 8, boByPhase: { bracket: 'bo3' } })).toEqual([])
    expect(droppedWithoutV2({ ...base, format: 'pools_single', boByPhase: { pool: 'bo1', bracket: 'bo3' }, importSource: { provider: 'leamateur', url: 'https://lol.leamateur.pro/tournaments/1', externalId: '1-1-1' } })).toEqual(['boByPhase', 'importSource'])
  })
})
