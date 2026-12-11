import { describe, expect, it } from 'vitest'
import { ITEM_CLASSES, appendName, championItemClass, filterItems, itemClass, itemTier, matchItem, matchSpell, readIconText, summonerKeysFromText } from '../../src/lib/matchupIconsCore'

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
    I(3072, 'Bloodthirster', 'Damage,LifeSteal', 3400), I(3508, 'Essence Reaver', 'Damage,CriticalStrike,ManaRegen,CooldownReduction,OnHit,AbilityHaste', 3050),
    I(3814, 'Edge of Night', 'Health,Damage,ArmorPenetration', 3000), I(6698, 'Profane Hydra', 'Damage,Active,CooldownReduction,ArmorPenetration,AbilityHaste', 2850),
    I(1036, 'Long Sword', 'Damage,Lane', 350, false, true), I(1052, 'Amplifying Tome', 'SpellDamage', 400, false, true),
  ]
  const cls = (id: number) => itemClass(ITEMS2.find((x) => x.id === id)!)
  it('maps each item to one class (DECISIONS 11/12)', () => {
    expect(cls(3078)).toBe('bruiser')
    expect(cls(3071)).toBe('bruiser')
    expect(cls(3075)).toBe('tank')
    expect(cls(3031)).toBe('adc')
    expect(cls(3153)).toBe('adc')
    expect(cls(3089)).toBe('ap')
    expect(cls(3190)).toBe('supp')
    expect(cls(6617)).toBe('supp')
    expect(cls(3087)).toBe('adc')
    expect(cls(6692)).toBe('bruiser')
    expect(cls(3057)).toBe('bruiser')
    expect(cls(3870)).toBe('supp')
    // ADC items no longer listed under Bruiser.
    expect(cls(3072)).toBe('adc')
    expect(cls(3508)).toBe('adc')
  })
  it('maps lethality items to Assassin', () => {
    expect(cls(3142)).toBe('assassin')
    expect(cls(3814)).toBe('assassin')
    expect(cls(6698)).toBe('assassin')
  })
  it('keeps basic components and consumables neutral', () => {
    expect(cls(1036)).toBeNull()
    expect(cls(1052)).toBeNull()
    expect(cls(2003)).toBeNull()
  })
  it('maps starters', () => {
    expect(cls(1054)).toBe('bruiser')
    expect(cls(1055)).toBe('adc')
    expect(cls(1056)).toBe('ap')
  })
  it('maps boots', () => {
    expect(cls(3047)).toBe('tank')
    expect(cls(3006)).toBe('adc')
    expect(cls(3020)).toBe('ap')
    expect(cls(3158)).toBeNull()
    expect(cls(3009)).toBeNull()
  })
  it('maps tiers', () => {
    const tier = (id: number) => itemTier(ITEMS2.find((x) => x.id === id)!)
    expect([tier(1054), tier(2003), tier(3047), tier(3057), tier(3078), tier(3870)]).toEqual(['starter', 'starter', 'boots', 'component', 'complete', 'complete'])
  })
  it('filters by tier, class and search (search ignores the tier)', () => {
    expect(filterItems(ITEMS2, { tier: 'starter', cls: null, q: '' }).map((i) => i.id)).toEqual([2003, 1036, 1056, 1055, 1054])
    expect(filterItems(ITEMS2, { tier: 'complete', cls: 'adc', q: '' }).map((i) => i.id)).toEqual([3087, 3508, 3153, 3072, 3031])
    expect(filterItems(ITEMS2, { tier: 'complete', cls: 'assassin', q: '' }).map((i) => i.id)).toEqual([3142, 6698, 3814])
    expect(filterItems(ITEMS2, { tier: 'complete', cls: 'bruiser', q: '' }).map((i) => i.id)).toEqual([6692, 3071, 3078])
    // Neutral items show under every class.
    expect(filterItems(ITEMS2, { tier: 'boots', cls: 'tank', q: '' }).map((i) => i.id)).toEqual([3158, 3009, 3047])
    expect(filterItems(ITEMS2, { tier: 'starter', cls: null, q: 'trinit' }).map((i) => i.id)).toEqual([3078])
  })
})

describe('championItemClass', () => {
  it('lane first for adc / supp, else the first Data Dragon tag', () => {
    expect(championItemClass(['Fighter', 'Assassin'], 'top')).toBe('bruiser')
    expect(championItemClass(['Assassin'], 'mid')).toBe('assassin')
    expect(championItemClass(['Assassin', 'Mage'], 'mid')).toBe('ap')
    expect(championItemClass(['Mage', 'Support'], 'mid')).toBe('ap')
    expect(championItemClass(['Mage', 'Support'], 'supp')).toBe('supp')
    expect(championItemClass(['Tank'], 'jgl')).toBe('tank')
    expect(championItemClass(['Fighter'], 'adc')).toBe('adc')
    expect(championItemClass([], 'mid')).toBeNull()
  })
})

describe('one class filter per complete item (DECISIONS 11/12, Data Dragon 16.24.1)', () => {
  const I = (id: number, name: string, tags: string, gold: number) => ({ id, name, tags: tags.split(','), gold, from: true, into: false })
  const COMPLETE = [
    I(3072, "Bloodthirster", 'Damage,LifeSteal', 3400),
    I(3508, "Essence Reaver", 'Damage,CriticalStrike,ManaRegen,CooldownReduction,OnHit,AbilityHaste', 3050),
    I(3071, "Black Cleaver", 'Health,Damage,CooldownReduction,OnHit,NonbootsMovement,ArmorPenetration,AbilityHaste', 3000),
    I(6692, "Eclipse", 'Damage,CooldownReduction,AbilityHaste', 2900),
    I(3142, "Youmuu's Ghostblade", 'Damage,Active,NonbootsMovement,ArmorPenetration', 2800),
    I(3181, "Hullbreaker", 'Health,Damage,NonbootsMovement', 3000),
    I(6610, "Sundered Sky", 'Health,Damage,CooldownReduction,AbilityHaste', 3100),
    I(6675, "Navori Flickerblade", 'CriticalStrike,AttackSpeed,NonbootsMovement', 2650),
    I(6672, "Kraken Slayer", 'Damage,AttackSpeed,OnHit,NonbootsMovement', 3000),
    I(3089, "Rabadon's Deathcap", 'SpellDamage', 3500),
    I(6653, "Liandry's Torment", 'Health,SpellDamage', 3000),
    I(4633, "Riftmaker", 'Health,SpellDamage,CooldownReduction,SpellVamp', 3100),
    I(3152, "Hextech Rocketbelt", 'Health,SpellDamage,Active,CooldownReduction,NonbootsMovement,AbilityHaste', 2650),
    I(3068, "Sunfire Aegis", 'Health,Armor,Aura,AbilityHaste', 2800),
    I(3075, "Thornmail", 'Health,Armor', 2450),
    I(3190, "Locket of the Iron Solari", 'Health,SpellBlock,Armor,Aura,Active,MagicResist,AbilityHaste', 2200),
    I(6617, "Moonstone Renewer", 'Health,SpellDamage,ManaRegen,CooldownReduction,AbilityHaste', 2200),
    I(3031, "Infinity Edge", 'CriticalStrike,Damage', 3500),
    I(3078, "Trinity Force", 'Health,Damage,AttackSpeed,CooldownReduction,OnHit,NonbootsMovement,AbilityHaste', 3333),
    I(3053, "Sterak's Gage", 'Health,Damage,Tenacity', 3200),
    I(3814, "Edge of Night", 'Health,Damage,ArmorPenetration', 3000),
    I(6694, "Serylda's Grudge", 'Damage,CooldownReduction,ArmorPenetration,AbilityHaste', 3000),
    I(6698, "Profane Hydra", 'Damage,Active,CooldownReduction,ArmorPenetration,AbilityHaste', 2850),
    I(3087, "Statikk Shiv", 'Damage,AttackSpeed,SpellDamage,OnHit,NonbootsMovement', 3000),
    I(3124, "Guinsoo's Rageblade", 'Damage,AttackSpeed,SpellDamage,OnHit', 3000),
    I(3146, "Hextech Gunblade", 'Damage,LifeSteal,SpellDamage,Active,SpellVamp', 3000),
    I(3115, "Nashor's Tooth", 'AttackSpeed,SpellDamage,OnHit,AbilityHaste', 2900),
    I(3004, "Manamune", 'Damage,Mana,CooldownReduction,OnHit,AbilityHaste', 2900),
    I(3139, "Mercurial Scimitar", 'SpellBlock,Damage,LifeSteal,Active,NonbootsMovement,Tenacity', 3200),
    I(3091, "Wit's End", 'SpellBlock,AttackSpeed,OnHit,Tenacity', 2800),
    I(6662, "Iceborn Gauntlet", 'Health,Armor,CooldownReduction,Slow,OnHit,AbilityHaste', 2900),
    I(2524, "Bandlepipes", 'Health,SpellBlock,Armor,AttackSpeed,NonbootsMovement,AbilityHaste', 2300),
    I(3504, "Ardent Censer", 'AttackSpeed,SpellDamage,ManaRegen,NonbootsMovement', 2200),
    I(6657, "Rod of Ages", 'Health,HealthRegen,SpellDamage,Mana,ManaRegen', 2600),
    I(4646, "Stormsurge", 'SpellDamage,GoldPer,NonbootsMovement,MagicPenetration', 2800),
    I(3302, "Terminus", 'Damage,AttackSpeed,OnHit,MagicPenetration,ArmorPenetration', 3000),
    I(3026, "Guardian Angel", 'Armor,Damage', 3200),
    I(6333, "Death's Dance", 'Armor,Damage,AbilityHaste', 3300),
    I(6631, "Stridebreaker", 'Health,Damage,AttackSpeed,Slow', 3300),
    I(2525, "Protoplasm Harness", 'Health,NonbootsMovement,Tenacity,AbilityHaste', 2600),
    I(6621, "Dawncore", 'SpellDamage,ManaRegen', 2500),
    I(3109, "Knight's Vow", 'Health,HealthRegen,Armor,Aura,Active,CooldownReduction,AbilityHaste', 2300),
    I(3110, "Frozen Heart", 'Armor,Mana,Aura,CooldownReduction,AbilityHaste', 2500),
    I(6664, "Hollow Radiance", 'Health,SpellBlock,HealthRegen,Aura,MagicResist,AbilityHaste', 2800),
    I(3161, "Spear of Shojin", 'Health,Damage,AbilityHaste', 3100),
    I(3074, "Ravenous Hydra", 'Damage,LifeSteal,CooldownReduction,OnHit,AbilityHaste', 3300),
    I(3157, "Zhonya's Hourglass", 'Armor,SpellDamage,Active', 3250),
    I(3135, "Void Staff", 'MagicPenetration,SpellDamage', 3000),
    I(3036, "Lord Dominik's Regards", 'Damage,CriticalStrike,ArmorPenetration', 3300),
    I(3153, "Blade of The Ruined King", 'Damage,AttackSpeed,LifeSteal,Slow,OnHit', 3200),
    I(1, 'Classless complete', '', 2500),
  ]
  it('never lists a complete item under two class filters', () => {
    const seen = new Map<number, string>()
    for (const cls of ITEM_CLASSES) {
      for (const it of filterItems(COMPLETE, { tier: 'complete', cls, q: '' })) {
        expect(seen.get(it.id), `${it.name} in ${seen.get(it.id)} and ${cls}`).toBeUndefined()
        seen.set(it.id, cls)
      }
    }
    // Every real item has its class; the classless one shows only under « Tous ».
    expect(seen.size).toBe(COMPLETE.length - 1)
    expect(seen.has(1)).toBe(false)
    expect(filterItems(COMPLETE, { tier: null, cls: null, q: '' }).some((i) => i.id === 1)).toBe(true)
    expect(filterItems(COMPLETE, { tier: null, cls: 'tank', q: '' }).some((i) => i.id === 1)).toBe(false)
  })
  it('keeps classless starters, components and boots under every class', () => {
    const basics = [{ id: 1036, name: 'Long Sword', tags: ['Damage', 'Lane'], gold: 350, from: false, into: true }, { id: 3158, name: 'Ionian Boots of Lucidity', tags: ['Boots', 'CooldownReduction'], gold: 900, from: true, into: true }]
    for (const cls of ITEM_CLASSES) expect(filterItems(basics, { tier: null, cls, q: '' }).map((i) => i.id)).toEqual([1036, 3158])
  })
})
