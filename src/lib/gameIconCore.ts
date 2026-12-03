/**
 * Game icons (DECISIONS 03/12): which official PNG of src/assets/game-icons stands for an objective, a structure or a
 * scoreboard stat. Pure (paths only), so the choice is tested without a bundler.
 * - A team (ally = blue « -100 », enemy = red « -200 », as in the game's scoreboard) picks the scoreboard icon when it
 *   has one; grubs and Atakhan have none and stay grey.
 * - No team: the grey « neutral » icon; the elder and the nexus, which have none, use the minimap's.
 * - A dragon with a known element: the minimap's coloured dragon of that element.
 */

export const GAME_ICON_KINDS = ['baron', 'dragon', 'elder', 'herald', 'grubs', 'atakhan', 'tower', 'inhibitor', 'nexus', 'kills', 'gold', 'minions'] as const
export type GameIconKind = (typeof GAME_ICON_KINDS)[number]
export const DRAGON_ELEMENTS = ['infernal', 'ocean', 'mountain', 'cloud', 'hextech', 'chemtech'] as const
export type DragonElement = (typeof DRAGON_ELEMENTS)[number]
/** blue / red: the map side; ally / enemy: us and them (ally drawn blue, enemy red, like the game's own scoreboard). */
export type GameIconTeam = 'blue' | 'red' | 'ally' | 'enemy'

const SCOREBOARD_TEAM = new Set<GameIconKind>(['baron', 'dragon', 'elder', 'herald', 'tower', 'inhibitor'])
const NEUTRAL: Partial<Record<GameIconKind, string>> = {
  baron: 'scoreboard/neutral-baron.png', dragon: 'scoreboard/neutral-dragon.png', herald: 'scoreboard/neutral-herald.png',
  grubs: 'scoreboard/neutral-grubs.png', atakhan: 'scoreboard/neutral-atakhan.png', tower: 'scoreboard/neutral-tower.png',
  inhibitor: 'scoreboard/neutral-inhibitor.png',
  elder: 'minimap/dragon_elder.png', nexus: 'minimap/nexus.png',
  kills: 'scoreboard/kills.png', gold: 'scoreboard/icon_gold.png', minions: 'scoreboard/icon_minions.png',
}

/** The icon's path inside src/assets/game-icons. */
export function gameIconPath(kind: GameIconKind, opts: { team?: GameIconTeam | null; element?: DragonElement | null } = {}): string {
  if (kind === 'dragon' && opts.element) return `minimap/dragon_${opts.element}.png`
  if (opts.team && SCOREBOARD_TEAM.has(kind)) return `scoreboard/${kind}-${opts.team === 'blue' || opts.team === 'ally' ? 100 : 200}.png`
  return NEUTRAL[kind] ?? 'minimap/dragon.png'
}

/** Riot's dragon sub-types (FIRE_DRAGON, « FIRE », …) → the element; the elder → null (it is its own kind). */
export function dragonElementOf(subType: string | null | undefined): DragonElement | null {
  const s = (subType ?? '').toUpperCase().replace(/_DRAGON$/, '')
  return ({ FIRE: 'infernal', WATER: 'ocean', EARTH: 'mountain', AIR: 'cloud', HEXTECH: 'hextech', CHEMTECH: 'chemtech' } as Record<string, DragonElement>)[s] ?? null
}

/** The app's objective names (several spellings across the screens) → the icon kind; null when there is none. */
export function gameIconKindOf(name: string | null | undefined): GameIconKind | null {
  const s = (name ?? '').toLowerCase().replace(/[^a-z]/g, '')
  if (!s) return null
  if (/^(baron|baronnashor|nashor|barons)$/.test(s)) return 'baron'
  if (/^(dragon|dragons|drake|drakes)$/.test(s)) return 'dragon'
  if (/^(elder|elderdragon|elders)$/.test(s)) return 'elder'
  if (/^(herald|riftherald|heralds)$/.test(s)) return 'herald'
  if (/^(grubs|grub|voidgrub|voidgrubs|horde)$/.test(s)) return 'grubs'
  if (/^(atakhan)$/.test(s)) return 'atakhan'
  if (/^(tower|towers|turret|turrets|towerbuilding)$/.test(s)) return 'tower'
  if (/^(inhibitor|inhibitors|inhib|inhibs|inhibitorbuilding)$/.test(s)) return 'inhibitor'
  if (/^(nexus)$/.test(s)) return 'nexus'
  if (/^(kill|kills)$/.test(s)) return 'kills'
  return null
}
