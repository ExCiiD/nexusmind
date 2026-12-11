import { describe, expect, it } from 'vitest'
import { appendName, championItemClass, filterItems, itemClasses, itemTier, matchItem, matchSpell, readIconText, summonerKeysFromText } from '../../src/lib/matchupIconsCore'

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

describe('summonerKeysFromText (older cards)', () => {
  const S = [...SPELLS, { key: 'SummonerBarrier', name: 'Barrière' }]
  it('reads the spells named, in order, four at most', () => {
    expect(summonerKeysFromText('flash+tp + Barrière', S)).toEqual(['SummonerFlash', 'SummonerTeleport', 'SummonerBarrier'])
    expect(summonerKeysFromText('Flash + TP ou Ignite', S)).toEqual(['SummonerFlash', 'SummonerTeleport', 'SummonerDot'])
    expect(summonerKeysFromText('', S)).toEqual([])
  })
})

describe('item classes and tiers (Data Dragon tags)', () => {
  const I = (id: number, name: string, tags: string, gold: number, from = true, into = false) => ({ id, name, tags: tags.split(','), gold, from, into })
  const ITEMS2 = [
    I(1054, "Doran's Shield", 'Health,HealthRegen,Lane', 450, false), I(1055, "Doran's Blade", 'Health,Damage,LifeSteal,SpellVamp,Lane', 450, false),
    I(1056, "Doran's Ring", 'Health,Lane,ManaRegen,SpellDamage', 400, false), I(2003, 'Health Potion', 'HealthRegen,Consumable,Lane,Jungle', 50, false),
    I(3078, 'Trinity Force', 'Health,Damage,AttackSpeed,CooldownReduction,OnHit,NonbootsMovement,AbilityHaste', 3333),
    I(3071, 'Black Cleaver', 'Health,Damage,CooldownReduction,OnHit,NonbootsMovement,ArmorPenetration,AbilityHaste', 3000),
    I(3075, 'Thornmail', 'Health,Armor', 2450), I(3031, 'Infinity Edge', 'CriticalStrike,Damage', 3500),
    I(3153, 'Blade of The Ruined King', 'Damage,AttackSpeed,LifeSteal,Slow,OnHit', 3200), I(3089, "Rabadon's Deathcap", 'SpellDamage', 3500),
    I(3190, 'Locket of the Iron Solari', 'Health,SpellBlock,Armor,Aura,Active,MagicResist,AbilityHaste', 2200),
    I(6617, 'Moonstone Renewer', 'Health,SpellDamage,ManaRegen,CooldownReduction,AbilityHaste', 2200),
    I(3087, 'Statikk Shiv', 'Damage,AttackSpeed,SpellDamage,OnHit,NonbootsMovement', 3000), I(6692, 'Eclipse', 'Damage,CooldownReduction,AbilityHaste', 2900),
    I(3142, "Youmuu's Ghostblade", 'Damage,Active,NonbootsMovement,ArmorPenetration', 2800),
    I(3047, 'Plated Steelcaps', 'Armor,Boots', 1200, true, true), I(3006, "Berserker's Greaves", 'AttackSpeed,Boots', 1100, true, true),
    I(3020, "Sorcerer's Shoes", 'Boots,MagicPenetration', 1100, true, true), I(3158, 'Ionian Boots of Lucidity', 'Boots,CooldownReduction', 900, true, true),
    I(3009, 'Boots of Swiftness', 'Boots', 1000, true, true), I(3057, 'Sheen', 'OnHit,AbilityHaste', 900, true, true),
    I(3870, 'Dream Maker', 'Health,HealthRegen,ManaRegen,Vision,GoldPer,Lane', 400, true, false),
  ]
  const cls = (id: number) => itemClasses(ITEMS2.find((x) => x.id === id)!)
  it('maps classes', () => {
    expect(cls(3078)).toEqual(['bruiser'])
    expect(cls(3071)).toEqual(['bruiser'])
    expect(cls(3075)).toEqual(['tank'])
    expect(cls(3031)).toEqual(['adc'])
    expect(cls(3153)).toEqual(['adc'])
    expect(cls(3089)).toEqual(['ap'])
    expect(cls(3190)).toEqual(['tank', 'supp'])
    expect(cls(6617)).toEqual(['ap', 'supp'])
    expect(cls(3087)).toEqual(['adc', 'ap'])
    expect(cls(6692)).toEqual(['bruiser'])
    expect(cls(3142)).toEqual(['bruiser'])
    expect(cls(3057)).toEqual(['bruiser'])
    expect(cls(3870)).toEqual(['supp'])
  })
  it('maps starters', () => {
    expect(cls(1054)).toEqual(['bruiser', 'tank'])
    expect(cls(1055)).toEqual(['bruiser', 'adc'])
    expect(cls(1056)).toEqual(['ap'])
  })
  it('maps boots', () => {
    expect(cls(3047)).toEqual(['bruiser', 'tank'])
    expect(cls(3006)).toEqual(['adc'])
    expect(cls(3020)).toEqual(['ap'])
    expect(cls(3158)).toEqual(['bruiser', 'ap', 'supp'])
    expect(cls(3009)).toEqual(['bruiser', 'tank', 'adc', 'ap', 'supp'])
  })
  it('maps tiers', () => {
    const tier = (id: number) => itemTier(ITEMS2.find((x) => x.id === id)!)
    expect([tier(1054), tier(2003), tier(3047), tier(3057), tier(3078), tier(3870)]).toEqual(['starter', 'starter', 'boots', 'component', 'complete', 'complete'])
  })
  it('filters by tier, class and search (search ignores the tier)', () => {
    expect(filterItems(ITEMS2, { tier: 'starter', cls: null, q: '' }).map((i) => i.id)).toEqual([2003, 1056, 1055, 1054])
    expect(filterItems(ITEMS2, { tier: 'complete', cls: 'adc', q: '' }).map((i) => i.id)).toEqual([3087, 3153, 3031])
    expect(filterItems(ITEMS2, { tier: 'starter', cls: null, q: 'trinit' }).map((i) => i.id)).toEqual([3078])
  })
})

describe('championItemClass', () => {
  it('lane first for adc / supp, else the first Data Dragon tag', () => {
    expect(championItemClass(['Fighter', 'Assassin'], 'top')).toBe('bruiser')
    expect(championItemClass(['Mage', 'Support'], 'mid')).toBe('ap')
    expect(championItemClass(['Mage', 'Support'], 'supp')).toBe('supp')
    expect(championItemClass(['Tank'], 'jgl')).toBe('tank')
    expect(championItemClass(['Fighter'], 'adc')).toBe('adc')
    expect(championItemClass([], 'mid')).toBeNull()
  })
})
