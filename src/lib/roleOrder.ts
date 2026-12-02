/**
 * The order of every team table and list (DECISIONS 02/12, the user: « les tableaux doivent toujours être dans
 * l'ordre »): Top, Jungle, Mid, ADC, Support, then a player without a role; members first, then trials and guests in
 * the same lane order. A header click may still sort a table; without one, this is the order.
 *
 * Roles are read in any of the shapes the app meets: ours (TOP, JUNGLE, MID, ADC, SUPPORT), Riot's (MIDDLE, BOTTOM,
 * UTILITY), short forms (BOT, SUP, JGL, JG) and any case.
 */
import { normalizeRole } from './teamIdentity'

export const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const
export type Lane = (typeof LANES)[number]

const SHORT: Record<string, Lane> = { BOT: 'ADC', SUP: 'SUPPORT', SUPP: 'SUPPORT', JGL: 'JUNGLE', JG: 'JUNGLE', JUNGLER: 'JUNGLE', MIDLANE: 'MID', TOPLANE: 'TOP', AD: 'ADC', CARRY: 'ADC' }

/** The lane of any role spelling; null when it is none of the five. */
export function laneOf(role: string | null | undefined): Lane | null {
  const r = normalizeRole(role?.trim())
  if ((LANES as readonly string[]).includes(r)) return r as Lane
  return SHORT[r] ?? null
}

/** 0 (Top) to 4 (Support); 5 for a player without a known role (after Support). */
export function roleRank(role: string | null | undefined): number {
  const lane = laneOf(role)
  return lane ? LANES.indexOf(lane) : LANES.length
}

/** Comparator on the lane: Top first, a missing role last. Ties keep their order (Array.prototype.sort is stable). */
export function compareRoles(a: string | null | undefined, b: string | null | undefined): number {
  return roleRank(a) - roleRank(b)
}

/**
 * A copy in lane order; members before trials and guests (`isGuest`), each group in lane order. Ties keep the order
 * they came in. `roleOf` reads the role (default: `role`).
 */
export function sortByRole<T>(items: readonly T[], opts: { roleOf?: (x: T) => string | null | undefined; isGuest?: (x: T) => boolean } = {}): T[] {
  const roleOf = opts.roleOf ?? ((x: T) => (x as { role?: string | null }).role)
  const guest = opts.isGuest ?? (() => false)
  return [...items].sort((a, b) => Number(guest(a)) - Number(guest(b)) || compareRoles(roleOf(a), roleOf(b)))
}
