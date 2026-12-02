/**
 * Champion Pool's player row (DECISIONS 02/12, the user: « au maximum 5 joueurs en première ligne, avec à côté de la
 * lane le statut sub / titulaire / essai ; les titulaires par défaut ; pouvoir changer le joueur de chacun des 5
 * slots »). One slot per lane, in lane order. Each lane lists who can play it: its starters, its subs, then its trial
 * players. The slot shows the remembered choice, else the first starter, else the first sub or trial; a lane with
 * nobody is empty (it offers to add a trial). Nothing is invented: a lane without a starter shows a sub as a sub.
 *
 * Status: the group roster's `RosterEntry.status` (docs/contracts/player-status.md: 'starter' | 'sub' | 'trial',
 * null for staff). A member's entry is found by puuid, then Riot ID, then name; their lane is the team member's role.
 */
import type { TeamMember } from './ipc'
import type { RosterEntry, TrialCandidate } from './trials'
import { LANES, laneOf, type Lane } from './roleOrder'
import { trialsForRole } from './trialPoolCore'

export type PlayerStatus = 'starter' | 'sub' | 'trial'

export type LaneOption =
  | { key: string; kind: 'member'; status: PlayerStatus | null; member: TeamMember; name: string }
  | { key: string; kind: 'trial'; status: 'trial'; candidate: TrialCandidate; name: string }

export interface LaneSlot {
  lane: Lane
  /** Everyone who can fill the lane: starters, subs, then trial players. */
  options: LaneOption[]
  /** What the slot shows; null = nobody for this lane. */
  shown: LaneOption | null
}

const norm = (s?: string | null) => (s ?? '').toLowerCase().trim()
export const memberKey = (id: string) => `member:${id}`
export const trialKey = (id: string) => `trial:${id}`

/** The group roster's entry of a local team member: by puuid, then Riot ID, then name (as LineupPanel does). */
export function rosterEntryOf(m: TeamMember, roster: readonly RosterEntry[]): RosterEntry | null {
  const riot = m.ign ? `${norm(m.ign)}#${norm(m.tagLine)}` : null
  return roster.find((r) => r.puuid && m.puuid && r.puuid === m.puuid)
    ?? (riot ? roster.find((r) => r.riotId && norm(r.riotId) === riot) : undefined)
    ?? roster.find((r) => norm(r.displayName) === norm(m.displayName))
    ?? null
}

const RANK: Record<string, number> = { starter: 0, sub: 1, trial: 2 }

/** The five slots, Top to Support. `chosen` = the remembered option key of each lane. */
export function laneSlots(
  members: readonly TeamMember[],
  roster: readonly RosterEntry[],
  trials: readonly TrialCandidate[],
  chosen: Partial<Record<Lane, string>> = {},
): LaneSlot[] {
  return LANES.map((lane) => {
    const mem: LaneOption[] = members
      .filter((m) => laneOf(m.role) === lane)
      .map((m) => ({ key: memberKey(m.id), kind: 'member' as const, member: m, name: m.displayName, status: rosterEntryOf(m, roster)?.status ?? null }))
      // Starters, subs, trying out, then unknown; ties keep the team's order.
      .sort((a, b) => (RANK[a.status ?? ''] ?? 3) - (RANK[b.status ?? ''] ?? 3))
    // The active trials of the lane, in the trials picker's order (trialing first, most recent first).
    const tri: LaneOption[] = trialsForRole([...trials], lane)
      .map((c) => ({ key: trialKey(c.id), kind: 'trial' as const, status: 'trial' as const, candidate: c, name: c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : c.displayName }))
    const options = [...mem, ...tri]
    const shown = options.find((o) => o.key === chosen[lane]) ?? options[0] ?? null
    return { lane, options, shown }
  })
}

/**
 * The status of a stats row (Stats collectives, Bilan): a trial mark wins, else the roster's (the row is a member's
 * user id, a guest's `guest:<id>`, or matched by puuid or name).
 */
export function statusOfStatsRow(
  row: { memberId: string; displayName: string; puuid?: string | null; guestId?: string | null },
  roster: readonly RosterEntry[],
  isTrial: boolean,
): PlayerStatus | null {
  if (isTrial) return 'trial'
  const guestId = row.guestId ?? (row.memberId.startsWith('guest:') ? row.memberId.slice(6) : null)
  const e = roster.find((r) => (r.userId && r.userId === row.memberId) || (guestId && r.guestId === guestId))
    ?? (row.puuid ? roster.find((r) => r.puuid === row.puuid) : undefined)
    ?? roster.find((r) => norm(r.displayName) === norm(row.displayName))
  return e?.status ?? null
}
