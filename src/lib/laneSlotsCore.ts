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
import { fullerRiotId, samePerson, type PersonKeys } from './personMatch'

export type PlayerStatus = 'starter' | 'sub' | 'trial'

export type LaneOption =
  /** A team member; `candidate` when they are also a trial candidate (one person: the pool here, the trial there). */
  /**
   * A team member; `candidate` when they are also a trial candidate (one person: the pool here, the trial there).
   * `offRole` (11/12): offered in a lane that is not their main one (played there in team games, or added by hand).
   */
  | { key: string; kind: 'member'; status: PlayerStatus | null; member: TeamMember; name: string; candidate?: TrialCandidate; offRole?: boolean }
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

const memberRiotId = (m: TeamMember) => (m.ign ? (m.tagLine ? `${m.ign}#${m.tagLine}` : m.ign) : null)
const memberKeys = (m: TeamMember, roster: readonly RosterEntry[]): PersonKeys => {
  const e = rosterEntryOf(m, roster)
  return { guestId: e?.guestId ?? null, puuid: m.puuid ?? e?.puuid ?? null, riotId: memberRiotId(m) ?? e?.riotId ?? null, name: m.displayName }
}
export const candidateKeys = (c: TrialCandidate): PersonKeys => ({
  guestId: c.guest?.id ?? c.guestId ?? null, puuid: c.guest?.puuid ?? null, riotId: c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : null, name: c.displayName,
})
const poolSize = (m: TeamMember) => m.champPool?.length ?? 0

/** The five slots, Top to Support. `chosen` = the remembered option key of each lane. */
export function laneSlots(
  members: readonly TeamMember[],
  roster: readonly RosterEntry[],
  trials: readonly TrialCandidate[],
  chosen: Partial<Record<Lane, string>> = {},
  /** 11/12: the lanes a member is also offered in besides their main one (poolRolesCore.extraLanesOf). */
  extraLanes: (m: TeamMember) => readonly Lane[] = () => [],
): LaneSlot[] {
  return LANES.map((lane) => {
    // One member per person: the line with the most pool wins (a roster line and its copy).
    const people: Array<{ m: TeamMember; keys: PersonKeys }> = []
    for (const m of members.filter((x) => laneOf(x.role) === lane)) {
      const keys = memberKeys(m, roster)
      const i = people.findIndex((x) => samePerson(x.keys, keys))
      if (i < 0) people.push({ m, keys })
      else if (poolSize(m) > poolSize(people[i].m)) people[i] = { m, keys: { ...people[i].keys, ...keys } }
    }
    // The active trials of the lane, in the trials picker's order (trialing first, most recent first); a trial
    // candidate who is also a member merges into the member (the pool) and gives it the trial dates and games.
    const trialsLeft: TrialCandidate[] = []
    const merged = new Map<TeamMember, TrialCandidate>()
    for (const c of trialsForRole([...trials], lane)) {
      const keys = candidateKeys(c)
      const owner = people.find((x) => samePerson(x.keys, keys))
      if (owner) { if (!merged.has(owner.m)) merged.set(owner.m, c) } else if (!trialsLeft.some((t) => samePerson(candidateKeys(t), keys))) trialsLeft.push(c)
    }
    const mem: LaneOption[] = people
      .map(({ m, keys }) => {
        const c = merged.get(m)
        const status = rosterEntryOf(m, roster)?.status ?? (c ? 'trial' : null)
        // A merged person reads by their full Riot ID (the trial file has it); a plain member keeps their name.
        const name = c ? fullerRiotId(c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : null, keys.riotId, m.displayName) ?? m.displayName : m.displayName
        return { key: memberKey(m.id), kind: 'member' as const, member: m, name, status, ...(c ? { candidate: c } : {}) }
      })
      // Starters, subs, trying out, then unknown; ties keep the team's order.
      .sort((a, b) => (RANK[a.status ?? ''] ?? 3) - (RANK[b.status ?? ''] ?? 3))
    // 11/12: the members of other lanes who also play this one (team games, or added by hand), after its own players.
    const off: LaneOption[] = []
    for (const m of members) {
      if (laneOf(m.role) === lane || !extraLanes(m).includes(lane)) continue
      const keys = memberKeys(m, roster)
      if (people.some((x) => samePerson(x.keys, keys)) || off.some((o) => o.kind === 'member' && samePerson(memberKeys(o.member, roster), keys))) continue
      off.push({ key: memberKey(m.id), kind: 'member', member: m, name: m.displayName, status: rosterEntryOf(m, roster)?.status ?? null, offRole: true })
    }
    const tri: LaneOption[] = trialsLeft
      .map((c) => ({ key: trialKey(c.id), kind: 'trial' as const, status: 'trial' as const, candidate: c, name: c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : c.displayName }))
    const options = [...mem, ...off, ...tri]
    const pick = chosen[lane]
    // A player of another lane is shown only when chosen: nothing is invented for a lane (an empty one stays empty).
    const shown = options.find((o) => o.key === pick || (o.kind === 'member' && o.candidate && trialKey(o.candidate.id) === pick)) ?? [...mem, ...tri][0] ?? null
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
