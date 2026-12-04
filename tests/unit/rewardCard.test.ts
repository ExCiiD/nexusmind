import { describe, expect, it } from 'vitest'
import type { PlayerTrophy, Tournament } from '../../src/lib/tournaments'
import { cardOfTournament, cardOfTrophy, emblemAlpha, filterCards, isSub, placeLabel, sortCards, tierOf, totalsOf, verticalNameSize } from '../../src/lib/rewardCard'

const trophy = (over: Partial<PlayerTrophy> = {}): PlayerTrophy => ({
  tournamentName: 'Ligue Nova', kind: 'regular', color: '#e0607a', logoPath: null, groupName: 'SLAY', placeFrom: 1, placeTo: 1,
  finishedOn: '2026-11-20', gamesPlayed: 14, gamesTotal: 14, ...over,
})
const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}(${Object.values(o).join(',')})` : k)

describe('Lot 26 · reward cards', () => {
  it('frames a card by its place: gold, silver, bronze (a shared 3rd too), plain from the Top 4', () => {
    expect(tierOf(1)).toBe('gold')
    expect(tierOf(2)).toBe('silver')
    expect(tierOf(3)).toBe('bronze')
    expect(tierOf(3, 4)).toBe('bronze')
    expect(tierOf(4)).toBe('plain')
    expect(tierOf(5, 6)).toBe('plain')
  })

  it('writes the place: 1st to 3rd, then « Top x »', () => {
    expect(placeLabel({ placeFrom: 1, placeTo: 1 }, t)).toBe('rewards.place1')
    expect(placeLabel({ placeFrom: 3, placeTo: 3 }, t)).toBe('rewards.place3')
    expect(placeLabel({ placeFrom: 5, placeTo: 6 }, t)).toBe('rewards.top(5-6)')
    expect(placeLabel({ placeFrom: 4, placeTo: 4 }, t)).toBe('rewards.top(4)')
  })

  it('makes a sub fainter: 30 % + 70 % × the games played, never 100 % without every game', () => {
    expect(emblemAlpha(cardOfTrophy(trophy(), 0))).toBe(1)
    expect(emblemAlpha(cardOfTrophy(trophy({ gamesPlayed: 0 }), 0))).toBe(0.3)
    expect(emblemAlpha(cardOfTrophy(trophy({ gamesPlayed: 7 }), 0))).toBe(0.65)
    expect(isSub(cardOfTrophy(trophy({ gamesPlayed: 13 }), 0))).toBe(true)
    // A team's card has no games: always full.
    expect(emblemAlpha({ gamesPlayed: null, gamesTotal: null })).toBe(1)
  })

  it('makes a team card only from a finished tournament with its place', () => {
    const base = { id: 't', groupId: 'g', seriesId: null, name: 'Cup', color: '#fff', logoPath: null, kind: 'oneshot', format: 'single_elim', bracketSize: 16, grandFinalReset: false, thirdPlaceMatch: false,
      startsOn: '2026-11-01', endsOn: '2026-11-02', gamesPerWeek: null, defaultBo: 'bo3', reminderWeekday: null, reminderHour: null, finishedAt: '2026-11-02T22:00:00Z' } as const
    expect(cardOfTournament({ ...base, status: 'ongoing', finalPlaceFrom: null, finalPlaceTo: null } as Tournament)).toBeNull()
    const c = cardOfTournament({ ...base, status: 'finished', finalPlaceFrom: 5, finalPlaceTo: 6 } as Tournament)
    expect(c).toMatchObject({ placeFrom: 5, placeTo: 6, teams: 16, finishedOn: '2026-11-02', gamesPlayed: null })
  })

  it('filters, sorts and counts', () => {
    const cards = [
      cardOfTrophy(trophy({ placeFrom: 4, placeTo: 4, finishedOn: '2026-10-01' }), 0),
      cardOfTrophy(trophy({ placeFrom: 2, placeTo: 2, kind: 'oneshot', groupName: 'Nox' }), 1),
      cardOfTrophy(trophy({ gamesPlayed: 2, gamesTotal: 5 }), 2),
    ]
    expect(filterCards(cards, 'first', 'all').length).toBe(1)
    expect(filterCards(cards, 'podium', 'all').length).toBe(1)
    expect(filterCards(cards, 'all', 'oneshot').length).toBe(1)
    expect(filterCards(cards, 'all', 'all', 'Nox').length).toBe(1)
    expect(sortCards(cards).map((c) => c.placeFrom)).toEqual([1, 2, 4])
    expect(totalsOf(cards)).toMatchObject({ first: 1, second: 1, tops: 1, tournaments: 3, asSub: 1, teams: 2 })
    expect(verticalNameSize('Cup')).toBe(10)
    expect(verticalNameSize('Clash du dimanche soir · édition hiver')).toBeLessThan(6)
  })
})

describe('Lot 26 · trophy room views', () => {
  it('puts the best card in the middle of the carousel, n°2 left, n°3 right, n°4 and n°5 at the ends', async () => {
    const { carouselRing, carouselOffset, carouselStep } = await import('../../src/lib/rewardCard')
    expect(carouselRing(5)).toEqual([3, 1, 0, 2, 4])
    expect([0, 1, 2, 3, 4].map((r) => carouselOffset(r, 0, 5))).toEqual([0, -1, 1, -2, 2])
    // One step right brings n°3 to the centre; n°4 wraps to the right end.
    expect(carouselStep(0, 1, 5)).toBe(2)
    expect([0, 1, 2, 3, 4].map((r) => carouselOffset(r, 2, 5))).toEqual([-1, -2, 0, 2, 1])
    expect(carouselStep(0, -1, 5)).toBe(1)
    expect(carouselRing(2)).toEqual([1, 0])
    expect(carouselOffset(1, 0, 2)).toBe(-1)
  })
  it('groups a year into four seasons, the best card first and the others by date', async () => {
    const { seasonsOf, yearsOf } = await import('../../src/lib/rewardCard')
    const c = (key: string, finishedOn: string, placeFrom = 4) => ({ ...cardOfTrophy(trophy({ finishedOn, placeFrom, placeTo: placeFrom }), 0), key })
    const cards = sortCards([c('a', '2026-02-03', 1), c('b', '2026-01-10'), c('c', '2026-03-01', 3), c('d', '2026-11-10', 2), c('e', '2025-12-01', 1)])
    expect(yearsOf(cards)).toEqual([2026, 2025])
    const s = seasonsOf(cards, 2026)
    expect(s.map((x) => x.best?.key ?? null)).toEqual(['a', null, null, 'd'])
    expect(s[0].others.map((x) => x.key)).toEqual(['b', 'c'])
    expect(s[3].firstMonth).toBe(9)
  })
})
