import { describe, expect, it } from 'vitest'
import { labCoverage } from '../../src/lib/teamMistakeLabCore'

// v2.0 feedback (11/12): « le Labo d'équipe ne montre que les erreurs d'ExCiiD et SuoMa ».
describe('labCoverage', () => {
  const roster = [
    { key: 'u1', userId: 'u1', name: 'ExCiiD' },
    { key: 'u2', userId: 'u2', name: 'SuoMa' },
    { key: 'u3', userId: 'u3', name: 'Kaito' },
    { key: 'guest:9', userId: null, name: 'Rook' },
  ]
  const games = [{ userId: 'u1', matchId: 'm1' }, { userId: 'u2', matchId: 'm1' }, { userId: 'u3', matchId: 'old' }]

  it('covers the players whose app sent a team game, and says why the others are absent', () => {
    const c = labCoverage(roster, games, new Set(['m1']))
    expect(c.covered).toEqual(['ExCiiD', 'SuoMa'])
    expect(c.absent).toEqual([
      { key: 'u3', name: 'Kaito', why: 'noGames' },
      { key: 'guest:9', name: 'Rook', why: 'noApp' },
    ])
  })

  it('without a game filter, every game sent counts', () => {
    expect(labCoverage(roster, games).covered).toEqual(['ExCiiD', 'SuoMa', 'Kaito'])
  })
})
