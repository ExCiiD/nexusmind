import { describe, expect, it } from 'vitest'
import { appendName, matchItem, matchSpell, readIconText } from '../../src/lib/matchupIconsCore'

const ITEMS = [
  { id: 1054, name: "Doran's Shield" }, { id: 2003, name: 'Health Potion' }, { id: 3047, name: 'Plated Steelcaps' }, { id: 3051, name: 'Hearthbound Axe' },
  { id: 3078, name: 'Trinity Force' }, { id: 3053, name: "Sterak's Gage" }, { id: 3076, name: 'Bramble Vest' }, { id: 3075, name: 'Thornmail' },
]
const ITEMS_FR = [{ id: 3078, name: 'Force de la trinité' }, { id: 3047, name: "Coques d'acier" }]
const SPELLS = [{ key: 'SummonerFlash', name: 'Flash' }, { key: 'SummonerTeleport', name: 'Teleport' }, { key: 'SummonerDot', name: 'Ignite' }]

const icons = (p: ReturnType<typeof readIconText>) => p.filter((x) => x.kind !== 'text').map((x) => (x.kind === 'item' ? x.id : x.kind === 'spell' ? x.key : ''))

describe('matchItem', () => {
  it('reads names, shorthands and parts of names', () => {
    expect(matchItem('Trinity Force', ITEMS)).toBe(3078)
    expect(matchItem('trinity', ITEMS)).toBe(3078)
    expect(matchItem('Tabi', ITEMS)).toBe(3047)
    expect(matchItem('Hearthbound Axe', ITEMS)).toBe(3051)
    expect(matchItem('sterak', ITEMS)).toBe(3053)
    expect(matchItem('force de la trinite', ITEMS_FR)).toBe(3078)
  })
  it('ignores unknown words and shorthands of items not in the list', () => {
    expect(matchItem('si', ITEMS)).toBeNull()
    expect(matchItem('heal', ITEMS)).toBeNull()
    expect(matchItem('zhonya', ITEMS)).toBeNull()
  })
})

describe('readIconText', () => {
  it('turns the user example into icons, separators kept', () => {
    const p = readIconText('Tabi → Hearthbound Axe → Trinity', 'item', ITEMS, [])
    expect(icons(p)).toEqual([3047, 3051, 3078])
    expect(p.map((x) => x.text).join('')).toBe('Tabi → Hearthbound Axe → Trinity')
  })
  it('keeps free words around the items', () => {
    const p = readIconText('Bramble si heal lourd', 'item', ITEMS, [])
    expect(icons(p)).toEqual([3076])
    expect(p.map((x) => x.text).join('')).toBe('Bramble si heal lourd')
  })
  it('reads summoner spells and their shorthands', () => {
    expect(icons(readIconText('Flash + TP', 'spell', [], SPELLS))).toEqual(['SummonerFlash', 'SummonerTeleport'])
    expect(icons(readIconText('flash/ignite', 'spell', [], SPELLS))).toEqual(['SummonerFlash', 'SummonerDot'])
  })
  it("doran's shield + pot", () => {
    expect(icons(readIconText("Doran's Shield + pot", 'item', ITEMS, []))).toEqual([1054, 2003])
  })
})

describe('appendName / matchSpell', () => {
  it('appends with an arrow or a plus', () => {
    expect(appendName('', 'Trinity Force', 'item')).toBe('Trinity Force')
    expect(appendName('Tabi', 'Trinity Force', 'item')).toBe('Tabi → Trinity Force')
    expect(appendName('Flash', 'Teleport', 'spell')).toBe('Flash + Teleport')
  })
  it('matches spells by name or key', () => {
    expect(matchSpell('SummonerFlash', SPELLS)).toBe('SummonerFlash')
    expect(matchSpell('Embrasement', SPELLS)).toBe('SummonerDot')
    expect(matchSpell('Nope', SPELLS)).toBeNull()
  })
})
