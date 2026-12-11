import type { CoachLevel, GroupRole, StaffRole } from './collab'
import { canManageTrials } from './permissions'
import type { GuestGame, TrialCandidate, TrialStatus } from './trials'
import { gamesInPeriod, winRateOf } from './tryoutsLogic'

/** docs/contracts/tryouts.md: owner, coach and manager write; the analyst reads only; a player sees nothing. */
const held = (role: GroupRole, staff: readonly StaffRole[], wanted: readonly string[]) => [role, ...staff].some((r) => wanted.includes(r))
/** Lot 25: the trials (files, evaluations, guests) — permissions.canManageTrials, the assistant coach included. */
export const canWriteTryouts = (role: GroupRole, staff: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): boolean => canManageTrials(role, staff, coachLevel)
export const canReadTryouts = (role: GroupRole, staff: readonly StaffRole[] = []): boolean => held(role, staff, ['owner', 'coach', 'manager', 'analyst'])

/** List order: in trial, invited, kept, rejected (the last one collapsed). */
export const LIST_ORDER: readonly TrialStatus[] = ['trialing', 'invited', 'kept', 'rejected']

export function groupByStatus(list: readonly TrialCandidate[]): Record<TrialStatus, TrialCandidate[]> {
  const out: Record<TrialStatus, TrialCandidate[]> = { trialing: [], invited: [], kept: [], rejected: [] }
  for (const c of list) out[c.status]?.push(c)
  for (const k of Object.keys(out) as TrialStatus[]) out[k].sort((a, b) => (b.periodStart ?? b.createdAt).localeCompare(a.periodStart ?? a.createdAt))
  return out
}

/** The games of a file over its trial period, and their win rate (0..1 or null). */
export function periodFigures(c: Pick<TrialCandidate, 'games' | 'periodStart' | 'periodEnd'>): { games: GuestGame[]; wins: number; losses: number; winRate: number | null } {
  const games = gamesInPeriod(c.games, c.periodStart, c.periodEnd)
  const wins = games.filter((g) => g.win === true).length
  const losses = games.filter((g) => g.win === false).length
  return { games, wins, losses, winRate: winRateOf(games) }
}

/** flex (440) vs scrim / custom (0) in the team games list. */
export const isFlex = (g: Pick<GuestGame, 'queueId'>): boolean => g.queueId === 440

/**
 * The i18n key of a tryouts error (Error.message carries the server's code). Falls back to the generic one.
 * `INVALID_INPUT:<reason>` keeps its reason.
 */
export function tryoutsErrorKey(err: unknown): string {
  const msg = (err as Error)?.message ?? ''
  const invalid = /INVALID_INPUT:(\w+)/.exec(msg)
  if (invalid) return `tryouts.errors.input_${invalid[1]}`
  for (const code of ['GROUP_FULL', 'DUPLICATE', 'LIMIT', 'FORBIDDEN', 'NOT_FOUND', 'NOT_AVAILABLE', 'NOT_MATCHING', 'ALREADY_MERGED', 'NOT_MERGED', 'NO_RIOT_ACCOUNT', 'INVALID_PLATFORM']) {
    if (msg.includes(code)) return `tryouts.errors.${code}`
  }
  if (/rate.?limit|429/i.test(msg)) return 'tryouts.errors.rateLimited'
  return 'tryouts.errors.generic'
}

/**
 * The group players seen on the guest's side in one game: the roster's current name for each puuid, else the Riot
 * game name seen in that match. Empty when the match details are not there (a game recorded before the migration).
 */
export function teammateNames(g: Pick<GuestGame, 'teammateList'>, roster: ReadonlyArray<{ puuid: string | null; displayName: string }>): string[] {
  return (g.teammateList ?? []).map((m) => roster.find((r) => r.puuid === m.puuid)?.displayName ?? m.name)
}
