/**
 * Champion Pool's player row (DECISIONS 02/12, the user: « au maximum 5 joueurs en première ligne, avec à côté de la
 * lane le statut sub / titulaire / essai ; les titulaires par défaut ; pouvoir changer le joueur de chacun des 5
 * slots »). One slot per lane, in lane order. Each lane lists who can play it: its starters, its subs, then its trial
 * players. 12/12: who plays where is rosterCore's (one roster on every screen). The slot shows the staff's pick (any
 * player of the roster: another lane's player, a sub, a trial), else the lane's starter, else its sub; a lane with a
 * trial only, or nobody, is empty.
 *
 * Status: the group roster's `RosterEntry.status` (docs/contracts/player-status.md: 'starter' | 'sub' | 'trial',
 * null for staff). A member's entry is found by puuid, then Riot ID, then name; their lane is the team member's role.
 */
import type { TeamMember } from './ipc'
import type { RosterEntry, TrialCandidate } from './trials'
import type { Lane } from './roleOrder'
import { buildRoster, defaultOfLane, playersOfLane, type RosterInputs, type RosterPlayer } from './rosterCore'
import { fullerRiotId, type PersonKeys } from './personMatch'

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

export const candidateKeys = (c: TrialCandidate): PersonKeys => ({
  guestId: c.guest?.id ?? c.guestId ?? null, puuid: c.guest?.puuid ?? null, riotId: c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : null, name: c.displayName,
})

/** The five slots, Top to Support. `chosen` = the remembered option key of each lane. */
export function laneSlots(
  members: readonly TeamMember[],
  roster: readonly RosterEntry[],
  trials: readonly TrialCandidate[],
  chosen: Partial<Record<Lane, string>> = {},
  /** 11/12: the lanes a member is also offered in besides their main one (poolRolesCore.extraLanesOf). */
  extraLanes: (m: TeamMember) => readonly Lane[] = () => [],
  /** 12/12: the lane on a player's profile, for a player with no lane set by the staff (rosterCore rule 2). */
  profileLaneOf?: RosterInputs['profileLaneOf'],
): LaneSlot[] {
  // 12/12 (DECISIONS « Un seul roster partout »): the roster is rosterCore's, the same on every screen.
  const r = buildRoster({ entries: roster, teamMembers: members, trials, profileLaneOf })
  const memberById = new Map(members.map((m) => [m.id, m]))
  const trialById = new Map(trials.map((c) => [c.id, c]))
  const optionOf = (p: RosterPlayer, offRole: boolean): LaneOption | null => {
    const m = p.teamMemberId ? memberById.get(p.teamMemberId) : undefined
    const c = p.trialId ? trialById.get(p.trialId) : undefined
    if (m) return { key: memberKey(m.id), kind: 'member', member: m, name: c ? fullerRiotId(c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : null, p.keys.riotId, m.displayName) ?? m.displayName : m.displayName, status: p.status, ...(c && p.isTrial ? { candidate: c } : {}), ...(offRole ? { offRole: true } : {}) }
    if (c && !offRole) return { key: trialKey(c.id), kind: 'trial', status: 'trial', candidate: c, name: p.name }
    return null
  }
  return r.lanes.map((line) => {
    const lane = line.lane
    const own = playersOfLane(line).map((p) => optionOf(p, false)).filter((o): o is LaneOption => !!o)
    // 12/12 (the user: « pouvoir afficher des joueurs différents… faire des drafts avec des personnes différentes »): every
    // other player of the roster can be picked here too, after the lane's own players, marked off-role. Those who play
    // the lane (11/12: team games or added by hand) come first. Never shown by default.
    const others = r.players.filter((p) => p.lane !== lane && p.teamMemberId)
    const plays = (p: RosterPlayer) => { const m = memberById.get(p.teamMemberId!); return !!m && extraLanes(m).includes(lane) }
    const off = [...others.filter(plays), ...others.filter((p) => !plays(p))]
      .map((p) => optionOf(p, true)).filter((o): o is LaneOption => !!o && !own.some((x) => x.key === o.key))
    const options = [...own, ...off]
    const pick = chosen[lane]
    // The staff's pick, any player; else the lane's starter, else its sub; an empty lane (or one with a trial only) stays empty.
    const def = defaultOfLane(line)
    const shown = options.find((o) => o.key === pick || (o.kind === 'member' && o.candidate && trialKey(o.candidate.id) === pick))
      ?? (def ? own.find((o) => (o.kind === 'member' ? o.member.id === def.teamMemberId : false)) : undefined) ?? null
    return { lane, options, shown }
  })
}

/**
 * The status of a stats row (Stats collectives, Bilan, Sessions d'équipe): a trial mark wins, else rosterCore's (the row is a member's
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
  if (!e) return null
  // 12/12: the status rosterCore gives (a trial the staff placed is a starter, a closed trial is no player).
  const r = buildRoster({ entries: [e] })
  return r.players[0]?.status ?? null
}
