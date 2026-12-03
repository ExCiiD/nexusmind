import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { DRAGON_ELEMENTS, GAME_ICON_KINDS, dragonElementOf, gameIconKindOf, gameIconPath } from '@/lib/gameIconCore'

const ROOT = path.resolve(__dirname, '../../src/assets/game-icons')

describe('game icons', () => {
  it('picks the scoreboard icon of a team, the grey one without, the coloured dragon of an element', () => {
    expect(gameIconPath('baron', { team: 'ally' })).toBe('scoreboard/baron-100.png')
    expect(gameIconPath('tower', { team: 'red' })).toBe('scoreboard/tower-200.png')
    expect(gameIconPath('grubs', { team: 'enemy' })).toBe('scoreboard/neutral-grubs.png') // no team version
    expect(gameIconPath('herald')).toBe('scoreboard/neutral-herald.png')
    expect(gameIconPath('elder')).toBe('minimap/dragon_elder.png')
    expect(gameIconPath('dragon', { element: 'ocean', team: 'blue' })).toBe('minimap/dragon_ocean.png')
  })

  it('every path it can give is a file of the assets folder', () => {
    const teams = [undefined, 'blue', 'red', 'ally', 'enemy'] as const
    const paths = new Set<string>()
    for (const k of GAME_ICON_KINDS) for (const team of teams) paths.add(gameIconPath(k, { team }))
    for (const element of DRAGON_ELEMENTS) paths.add(gameIconPath('dragon', { element }))
    for (const p of paths) expect(fs.existsSync(path.join(ROOT, p)), p).toBe(true)
  })

  it('reads Riot dragon sub-types and the app objective names', () => {
    expect(dragonElementOf('FIRE_DRAGON')).toBe('infernal')
    expect(dragonElementOf('AIR')).toBe('cloud')
    expect(dragonElementOf('ELDER_DRAGON')).toBeNull()
    expect(gameIconKindOf('dragons')).toBe('dragon')
    expect(gameIconKindOf('voidgrub')).toBe('grubs')
    expect(gameIconKindOf('turret')).toBe('tower')
    expect(gameIconKindOf('inhibs')).toBe('inhibitor')
    expect(gameIconKindOf('firstBlood')).toBeNull()
  })
})
