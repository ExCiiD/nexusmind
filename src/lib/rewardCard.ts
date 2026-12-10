/**
 * Lot 26 · the reward is the card itself (DECISIONS 04/12 « Récompenses = cartes collectibles seulement »): a collectible
 * card whose frame follows the final place — legendary gold for the 1st, silver for the 2nd, bronze for the 3rd, plain
 * from the Top 4 — with the tournament's logo (or the default emblem and its name) in the centre, the place and the
 * tournament's name written by the app. A sub's card keeps the same frame, its emblem fainter (30 % + 70 % × the
 * games played, bracketCore.rewardOpacity). Pure, tested (tests/unit/rewardCard.test.ts).
 */
import { rewardOf, rewardOpacity, isOpenPlace } from './bracketCore'
import type { PlayerTrophy, Tournament, TournamentKind } from './tournaments'

export type RewardTier = 'gold' | 'silver' | 'bronze' | 'plain'

/** One card of a trophy room. */
export interface RewardCardData {
  key: string
  tournamentName: string
  kind: TournamentKind
  /** #RRGGBB, tints the background and the glow. */
  color: string
  logoPath: string | null
  placeFrom: number
  placeTo: number
  /** YYYY-MM-DD. */
  finishedOn: string
  /** Teams in the bracket (« sur 16 »), when known. */
  teams: number | null
  /** The team (a player's room: the group it was won with). */
  groupName: string | null
  /** A player's games (null on a team's card). */
  gamesPlayed: number | null
  gamesTotal: number | null
}

/** The frame of a place (a shared 3rd place, « Top 3-4 », is bronze). */
export function tierOf(placeFrom: number, placeTo: number = placeFrom): RewardTier {
  if (placeFrom === 1 && placeTo === 1) return 'gold'
  if (placeFrom === 2 && placeTo === 2) return 'silver'
  if (placeFrom === 3) return 'bronze'
  return 'plain'
}

type T = (k: string, o?: Record<string, unknown>) => string

/** « 1re place », « 2e place », « 3e place », « Top 3-4 », « Top 5-6 ». */
export function placeLabel(d: Pick<RewardCardData, 'placeFrom' | 'placeTo'>, t: T): string {
  // Counter-audit N18: out in the pools without a place, never « Top 2+ ».
  if (isOpenPlace(d.placeFrom, d.placeTo)) return t('rewards.poolsOut')
  const r = rewardOf(d.placeFrom, d.placeTo)
  if (r.tier === 'top') return t('rewards.top', { label: r.label })
  return t(`rewards.place${Math.min(3, Math.max(1, d.placeFrom))}`)
}

/** The opacity of the card's emblem: 1 for a team's card, 30 % + 70 % × the share played for a player. */
export const emblemAlpha = (d: Pick<RewardCardData, 'gamesPlayed' | 'gamesTotal'>) =>
  d.gamesPlayed === null || d.gamesTotal === null ? 1 : rewardOpacity(d.gamesPlayed, d.gamesTotal)

export const isSub = (d: Pick<RewardCardData, 'gamesPlayed' | 'gamesTotal'>) =>
  d.gamesPlayed !== null && d.gamesTotal !== null && d.gamesTotal > 0 && d.gamesPlayed < d.gamesTotal

/** A team's card from one of its finished tournaments. */
export function cardOfTournament(t: Tournament, groupName: string | null = null): RewardCardData | null {
  if (t.status !== 'finished' || !t.finalPlaceFrom) return null
  return {
    key: `t:${t.id}`, tournamentName: t.name, kind: t.kind, color: t.color, logoPath: t.logoPath,
    placeFrom: t.finalPlaceFrom, placeTo: t.finalPlaceTo ?? t.finalPlaceFrom, finishedOn: (t.finishedAt ?? t.endsOn).slice(0, 10),
    teams: t.bracketSize, groupName, gamesPlayed: null, gamesTotal: null,
  }
}

/** A player's card (get_player_trophies). */
export function cardOfTrophy(p: PlayerTrophy, i: number): RewardCardData {
  return {
    key: `p:${i}:${p.tournamentName}:${p.finishedOn}`, tournamentName: p.tournamentName, kind: p.kind, color: p.color, logoPath: p.logoPath,
    placeFrom: p.placeFrom, placeTo: p.placeTo, finishedOn: p.finishedOn.slice(0, 10), teams: null, groupName: p.groupName,
    gamesPlayed: p.gamesPlayed, gamesTotal: p.gamesTotal,
  }
}

export type RewardFilter = 'all' | 'first' | 'podium' | 'tops'
export type KindFilter = 'all' | TournamentKind

export function filterCards(cards: readonly RewardCardData[], f: RewardFilter, k: KindFilter, team: string | null = null): RewardCardData[] {
  return cards.filter((c) => {
    const tier = tierOf(c.placeFrom, c.placeTo)
    if (f === 'first' && tier !== 'gold') return false
    if (f === 'podium' && tier !== 'silver' && tier !== 'bronze') return false
    if (f === 'tops' && tier !== 'plain') return false
    if (k !== 'all' && c.kind !== k) return false
    if (team && c.groupName !== team) return false
    return true
  })
}

/** Best places first (an open « out in the pools » last), then the most recent. */
const sortPlace = (c: RewardCardData) => (isOpenPlace(c.placeFrom, c.placeTo) ? Number.MAX_SAFE_INTEGER : c.placeFrom)
export const sortCards = (cards: readonly RewardCardData[]) =>
  [...cards].sort((a, b) => sortPlace(a) - sortPlace(b) || a.placeTo - b.placeTo || b.finishedOn.localeCompare(a.finishedOn))

export interface RewardTotals { first: number; second: number; third: number; tops: number; tournaments: number; asSub: number; games: number; teams: number }
export function totalsOf(cards: readonly RewardCardData[]): RewardTotals {
  const tiers = cards.map((c) => tierOf(c.placeFrom, c.placeTo))
  return {
    first: tiers.filter((x) => x === 'gold').length,
    second: tiers.filter((x) => x === 'silver').length,
    third: tiers.filter((x) => x === 'bronze').length,
    tops: tiers.filter((x) => x === 'plain').length,
    tournaments: cards.length,
    asSub: cards.filter(isSub).length,
    games: cards.reduce((n, c) => n + (c.gamesPlayed ?? 0), 0),
    teams: new Set(cards.map((c) => c.groupName).filter(Boolean)).size,
  }
}

/** The vertical name's size (cqw): long names get smaller so no word is cut. */
export const verticalNameSize = (name: string) => Math.max(5.2, Math.min(10, 120 / Math.max(1, name.length)))

/**
 * Lot 26 · the trophy room's carousel (DECISIONS 04/12): the ranks left → right on its ring, the best in the middle, then
 * alternately left and right (n°2 left, n°3 right, n°4 far left, n°5 far right).
 */
export function carouselRing(n: number): number[] {
  const ring: number[] = []
  for (let r = 0; r < n; r++) {
    if (r === 0) ring.push(0)
    else if (r % 2 === 1) ring.unshift(r)
    else ring.push(r)
  }
  return ring
}

/** Where `rank` sits from the centre card `center` on the ring (0 = centre, -1 left, +1 right…), the ring wrapping. */
export function carouselOffset(rank: number, center: number, n: number): number {
  const ring = carouselRing(n)
  const d = (((ring.indexOf(rank) - ring.indexOf(center)) % n) + n) % n
  // An even ring has one more place on the left (its odd ranks): the half-way card goes left.
  return d >= Math.ceil(n / 2) ? d - n : d
}

/** The rank brought to the centre by one step left (-1) or right (+1). */
export function carouselStep(center: number, dir: -1 | 1, n: number): number {
  const ring = carouselRing(n)
  return ring[(ring.indexOf(center) + dir + n) % n]
}

/** The years that have cards, the latest first. */
export const yearsOf = (cards: readonly RewardCardData[]) =>
  [...new Set(cards.map((c) => Number(c.finishedOn.slice(0, 4))))].sort((a, b) => b - a)

export interface RewardSeason { season: 0 | 1 | 2 | 3; firstMonth: number; best: RewardCardData | null; others: RewardCardData[] }

/**
 * The timeline (« Frise »): a year's four seasons of three months (winter = January–March…), each with its best card
 * (`cards` come best first, as sortCards gives them) and the others in date order.
 */
export function seasonsOf(cards: readonly RewardCardData[], year: number): RewardSeason[] {
  return ([0, 1, 2, 3] as const).map((season) => {
    const list = cards.filter((c) => Number(c.finishedOn.slice(0, 4)) === year && Math.floor((Number(c.finishedOn.slice(5, 7)) - 1) / 3) === season)
    const best = list[0] ?? null
    const others = list.slice(1).sort((a, b) => a.finishedOn.localeCompare(b.finishedOn))
    return { season, firstMonth: season * 3, best, others }
  })
}
