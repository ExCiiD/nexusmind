/**
 * « Fiches matchup » · item and summoner-spell icons (user 10/12: « ajoute les icônes d'items… remplace l'écrit par des
 * icônes si le user écrit comme dans l'exemple », « icônes de summoners également »). The build and summoner fields stay
 * plain text (exports, imports and older cards unchanged); this reads the text into pieces — an item or a spell where a
 * name or a common shorthand is recognised (« Tabi », « Trinity », « TP »), the rest as written — and the editor's
 * pickers write names into the text.
 *
 * Pure: the item and spell lists come from Data Dragon (the UI's language), passed in.
 */

export interface IconItem { id: number; name: string }
export interface IconSpell { key: string; name: string }

export type IconPiece =
  | { kind: 'text'; text: string }
  | { kind: 'item'; text: string; id: number }
  | { kind: 'spell'; text: string; key: string }

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')

/** Shorthands players write, any language → Data Dragon item id. Kept only when the id exists in the current list. */
export const ITEM_ALIASES: Record<string, number> = {
  tabi: 3047, tabis: 3047, steelcaps: 3047, ninjatabi: 3047,
  trinity: 3078, tf: 3078, triforce: 3078,
  bork: 3153, botrk: 3153, ie: 3031, ga: 3026, bt: 3072, dcap: 3089, rabadon: 3089, zhonya: 3157, zhonyas: 3157,
  dblade: 1055, doranblade: 1055, doransblade: 1055, dshield: 1054, doranshield: 1054, doransshield: 1054, dring: 1056, doranring: 1056, doransring: 1056,
  plated: 3047, platedsteelcaps: 3047, trinityforce: 3078, hearthboundaxe: 3051,
  mercs: 3111, merc: 3111, mercury: 3111, lucidity: 3158, ionian: 3158, sorcs: 3020, sorc: 3020,
  zerks: 3006, berserkers: 3006, swifties: 3009, sheen: 3057, tiamat: 3077, sterak: 3053, steraks: 3053,
  titanic: 3748, ravenous: 3074, cleaver: 3071, bc: 3071, dd: 6333, deathsdance: 6333, bramble: 3076, thornmail: 3075,
  visage: 3065, fon: 4401, pink: 2055, ward: 2055, pot: 2003, pots: 2003, potion: 2003, longsword: 1036,
  hearthbound: 3051, axe: 3051, kraken: 6672, liandry: 6653, liandrys: 6653, exec: 3123, executioner: 3123,
}

/** Shorthands for summoner spells → Data Dragon key (classic map). */
export const SPELL_ALIASES: Record<string, string> = {
  flash: 'SummonerFlash', f: 'SummonerFlash', saut: 'SummonerFlash',
  tp: 'SummonerTeleport', teleport: 'SummonerTeleport', teleportation: 'SummonerTeleport',
  ignite: 'SummonerDot', ign: 'SummonerDot', embrasement: 'SummonerDot', dot: 'SummonerDot',
  exhaust: 'SummonerExhaust', exh: 'SummonerExhaust', fatigue: 'SummonerExhaust',
  ghost: 'SummonerHaste', fantome: 'SummonerHaste', haste: 'SummonerHaste',
  heal: 'SummonerHeal', soin: 'SummonerHeal', soins: 'SummonerHeal',
  barrier: 'SummonerBarrier', barriere: 'SummonerBarrier',
  cleanse: 'SummonerBoost', purge: 'SummonerBoost', purification: 'SummonerBoost',
  smite: 'SummonerSmite', chatiment: 'SummonerSmite',
}

/** Separators kept as text between pieces: arrows, « > », commas, « + », « / », « | », « then / puis / ou / or ». */
const SEP = /(\s*(?:→|->|=>|>|,|\+|\/|\||;|\bthen\b|\bpuis\b|\bou\b|\bor\b|\bet\b|\band\b|\binto\b)\s*)/i

/** One name or shorthand → item id: exact name (accents, case, punctuation ignored), shorthand, else a unique item one of whose words starts with it (5+ letters). */
export function matchItem(token: string, items: readonly IconItem[]): number | null {
  const f = fold(token)
  if (f.length < 2) return null
  const exact = items.find((i) => fold(i.name) === f)
  if (exact) return exact.id
  const alias = ITEM_ALIASES[f]
  if (alias && items.some((i) => i.id === alias)) return alias
  // A part of a name: the start of one of its words, 5 letters at least (« sterak », « bramble »; not « heal » → Health Potion).
  if (f.length < 5) return null
  const near = items.filter((i) => i.name.split(/[\s-]+/).some((w) => fold(w).startsWith(f)))
  return near.length === 1 ? near[0].id : null
}

export function matchSpell(token: string, spells: readonly IconSpell[]): string | null {
  const f = fold(token)
  if (!f) return null
  const exact = spells.find((s) => fold(s.name) === f || fold(s.key) === f)
  if (exact) return exact.key
  const alias = SPELL_ALIASES[f]
  return alias && spells.some((s) => s.key === alias) ? alias : null
}

/** A build or summoner text → pieces, in order; separators and unrecognised words stay text. */
export function readIconText(text: string, kind: 'item' | 'spell', items: readonly IconItem[], spells: readonly IconSpell[]): IconPiece[] {
  const out: IconPiece[] = []
  for (const part of text.split(SEP)) {
    if (!part) continue
    if (SEP.test(part) && part.trim().match(/^(→|->|=>|>|,|\+|\/|\||;|then|puis|ou|or|et|and|into)$/i)) { out.push({ kind: 'text', text: part }); continue }
    // « Tabi first » / « Doran's Shield + pot »: try the whole token, then its words.
    const whole = kind === 'item' ? matchItem(part, items) : matchSpell(part, spells)
    if (whole != null) { out.push(kind === 'item' ? { kind: 'item', text: part.trim(), id: whole as number } : { kind: 'spell', text: part.trim(), key: whole as string }); continue }
    const words = part.split(/(\s+)/)
    for (const w of words) {
      const hit = w.trim() ? (kind === 'item' ? matchItem(w, items) : matchSpell(w, spells)) : null
      if (hit != null && (kind === 'spell' || w.trim().length >= 2)) out.push(kind === 'item' ? { kind: 'item', text: w, id: hit as number } : { kind: 'spell', text: w, key: hit as string })
      else if (out.length && out[out.length - 1].kind === 'text') (out[out.length - 1] as { text: string }).text += w
      else out.push({ kind: 'text', text: w })
    }
  }
  return out.filter((p) => p.kind !== 'text' || p.text !== '')
}

/** Appends a name to a build text with an arrow (« Doran's Shield → Plated Steelcaps »), or to summoners with « + ». */
export function appendName(text: string, name: string, kind: 'item' | 'spell'): string {
  const t = text.trim()
  return t ? `${t}${kind === 'item' ? ' → ' : ' + '}${name}` : name
}

/**
 * Older cards wrote summoners as text (« Flash + TP », « flash+tp + Barrière »): the spells it names, in order, as
 * picks — the first two are the pair, the next two alternatives. Used once when such a card is opened or shown.
 */
export function summonerKeysFromText(text: string, spells: readonly IconSpell[]): string[] {
  const keys: string[] = []
  for (const p of readIconText(text, 'spell', [], spells)) if (p.kind === 'spell' && !keys.includes(p.key)) keys.push(p.key)
  return keys.slice(0, 4)
}

// ── Item classes and tiers (Chief 10/12: filters bruiser / tank / adc / ap / supp in the item picker) ───────────────

export const ITEM_CLASSES = ['bruiser', 'tank', 'adc', 'ap', 'supp'] as const
export type ItemClass = (typeof ITEM_CLASSES)[number]
export const ITEM_TIERS = ['starter', 'component', 'boots', 'complete'] as const
export type ItemTier = (typeof ITEM_TIERS)[number]

/** What the picker needs of a Data Dragon item (tags, total gold, whether it builds from / into other items). */
export interface PickItem { id: number; name: string; tags: readonly string[]; gold: number; from: boolean; into: boolean }

/**
 * The classes an item suits, from its Data Dragon tags (an item may suit several, e.g. Statikk Shiv adc + ap, Locket tank
 * + supp; Swiftness boots suit all):
 *   supp — support quest items (GoldPer), mana-regen utility (with an aura, an active or haste) outside lane starters, resist auras;
 *   ap — ability power or magic penetration;
 *   adc — critical strike, attack speed with damage and no health, life steal with damage, attack-speed boots;
 *   tank — health / armor / magic resist without damage, ability power, crit, attack speed or mana regen; resist boots;
 *   bruiser — damage with health, resists, tenacity or haste (no crit), damage alone (lethality), Sheen-like on-hit haste,
 *             resist and haste boots, Doran's Shield.
 */
export function itemClasses(it: Pick<PickItem, 'tags' | 'gold'>): ItemClass[] {
  const has = (t: string) => it.tags.includes(t)
  const dmg = has('Damage'), hp = has('Health'), crit = has('CriticalStrike'), as = has('AttackSpeed'), ap = has('SpellDamage') || has('MagicPenetration')
  const resist = has('Armor') || has('SpellBlock'), boots = has('Boots'), lane = has('Lane'), haste = has('AbilityHaste') || has('CooldownReduction')
  const out = new Set<ItemClass>()
  if (has('GoldPer') || (has('ManaRegen') && !lane && !dmg && !crit && (has('Aura') || has('Active') || haste || ap)) || (has('Aura') && resist)) out.add('supp')
  if (ap) out.add('ap')
  if (crit || (as && dmg && !hp) || (has('LifeSteal') && dmg) || (boots && as)) out.add('adc')
  if ((hp || resist) && !dmg && !ap && !crit && !as && !has('ManaRegen') && !has('GoldPer')) out.add('tank')
  if ((dmg && !crit && (hp || resist || has('Tenacity') || haste)) || (dmg && !crit && !as && !ap) || (has('OnHit') && haste && !as) || (boots && (resist || haste)) || (lane && hp && has('HealthRegen') && !dmg && !ap && !has('GoldPer'))) out.add('bruiser')
  if (boots && haste) { out.add('ap'); out.add('supp') }
  if (boots && !resist && !as && !haste && !ap) for (const c of ITEM_CLASSES) out.add(c)
  return ITEM_CLASSES.filter((c) => out.has(c))
}

/** starter (lane / jungle starters, consumables), boots, component (builds into something), complete (the rest). */
export function itemTier(it: Pick<PickItem, 'tags' | 'gold' | 'from' | 'into'>): ItemTier {
  const has = (t: string) => it.tags.includes(t)
  if (has('Consumable') || ((has('Lane') || has('Jungle')) && !it.from && it.gold <= 500)) return 'starter'
  if (has('Boots')) return 'boots'
  if (it.into) return 'component'
  return 'complete'
}

/** The picker's list: tier and class filters and a search (accents and case ignored), sorted by gold then name. */
export function filterItems<T extends PickItem>(items: readonly T[], f: { tier: ItemTier | null; cls: ItemClass | null; q: string }): T[] {
  const fold2 = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const q = fold2(f.q.trim())
  return items
    .filter((i) => !q || fold2(i.name).includes(q))
    .filter((i) => q || f.tier == null || itemTier(i) === f.tier)
    .filter((i) => f.cls == null || itemClasses(i).includes(f.cls))
    .sort((a, b) => a.gold - b.gold || a.name.localeCompare(b.name))
}

/** The class an item list opens on: the lane for adc / support, else the champion's first Data Dragon tag. */
export function championItemClass(tags: readonly string[], lane: string | null): ItemClass | null {
  if (lane === 'supp') return 'supp'
  if (lane === 'adc') return 'adc'
  const byTag: Record<string, ItemClass> = { Marksman: 'adc', Mage: 'ap', Tank: 'tank', Fighter: 'bruiser', Assassin: 'bruiser', Support: 'supp' }
  for (const t of tags) if (byTag[t]) return byTag[t]
  return null
}
