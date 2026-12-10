import { describe, expect, it } from 'vitest'
import { emptyContent, type MatchupRow } from '../../src/lib/matchupBoardCore'
import { buildLiveSheet, parseLiveGame, pickLaneOpponent } from '../../src/lib/matchupLiveCore'

const row = (opponent: string, o: Partial<MatchupRow> = {}): MatchupRow => ({
  id: 'm-' + opponent, champion: 'Jax', lane: 'top', opponent, verdict: 'skill', runePageId: null, content: emptyContent(), updatedAt: '2026-12-01T00:00:00.000Z', ...o,
})

describe('pickLaneOpponent', () => {
  it('trusts a unique enemy position first', () => {
    expect(pickLaneOpponent('Jax', 'top', [{ key: 'Lux', lane: 'mid' }, { key: 'Darius', lane: 'top' }], [])).toBe('Darius')
  })
  it('else the only enemy with a card on this board', () => {
    const enemies = [{ key: 'Lux', lane: null }, { key: 'Fiora', lane: null }, { key: 'Jinx', lane: null }]
    expect(pickLaneOpponent('Jax', 'top', enemies, [row('Fiora'), row('Zed', { lane: 'mid' })])).toBe('Fiora')
  })
  it("else the only enemy whose first role is the lane", () => {
    expect(pickLaneOpponent('Jax', 'top', [{ key: 'Lux', lane: null }, { key: 'Darius', lane: null }, { key: 'Jinx', lane: null }], [])).toBe('Darius')
  })
  it('null when unsure (two candidates) or without lane', () => {
    expect(pickLaneOpponent('Jax', 'top', [{ key: 'Darius', lane: null }, { key: 'Garen', lane: null }], [])).toBeNull()
    expect(pickLaneOpponent('Jax', null, [{ key: 'Darius', lane: 'top' }], [])).toBeNull()
  })
})

describe('parseLiveGame', () => {
  const data = {
    activePlayer: { riotId: 'Me#EUW' },
    allPlayers: [
      { riotId: 'Me#EUW', team: 'ORDER', position: 'TOP', rawChampionName: 'game_character_displayname_Jax', championName: 'Jax' },
      { riotId: 'A#1', team: 'ORDER', position: 'MIDDLE', rawChampionName: 'game_character_displayname_Ahri' },
      { riotId: 'B#1', team: 'CHAOS', position: 'TOP', rawChampionName: 'game_character_displayname_MonkeyKing', championName: 'Wukong' },
      { riotId: 'C#1', team: 'CHAOS', position: '', rawChampionName: 'game_character_displayname_Lux' },
      { riotId: 'D#1', team: 'CHAOS', position: 'BOTTOM', rawChampionName: '<script>' },
    ],
  }
  it('reads my champion and lane, and the enemies by their raw key', () => {
    expect(parseLiveGame(data)).toEqual({ champion: 'Jax', lane: 'top', enemies: [{ key: 'MonkeyKing', lane: 'top' }, { key: 'Lux', lane: null }] })
  })
  it('null when I am not found', () => {
    expect(parseLiveGame({ ...data, activePlayer: { riotId: 'Nobody' } })).toBeNull()
    expect(parseLiveGame(null)).toBeNull()
  })
})

describe('buildLiveSheet', () => {
  it('shows the card of the deduced opponent, or the one the player picked', () => {
    const rows = [row('Darius'), row('Garen')]
    const enemies = [{ key: 'Darius', lane: null }, { key: 'Garen', lane: null }]
    const auto = buildLiveSheet('champselect', 'Jax', 'top', enemies, null, rows, [])
    expect(auto.opponent).toBeNull()
    const picked = buildLiveSheet('champselect', 'Jax', 'top', enemies, 'Garen', rows, [])
    expect(picked).toMatchObject({ opponent: 'Garen', chosen: true, card: { id: 'm-Garen' } })
    // A pick no longer among the enemies (they swapped) is ignored.
    expect(buildLiveSheet('ingame', 'Jax', 'top', [{ key: 'Darius', lane: 'top' }], 'Garen', rows, []).opponent).toBe('Darius')
  })
})
