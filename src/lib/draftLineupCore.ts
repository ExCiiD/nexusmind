/**
 * Draft Sim · the lineup (DECISIONS 02/12; statuses: docs/contracts/player-status.md). One player per lane, picked among
 * the lane's players (starters, subs, trial players). 12/12: the roster is rosterCore's (one roster on every
 * screen); default = the lane's starter, else its sub; a trial or another lane's player only when the staff picks them. The pools, threats and role
 * guesses of the simulation read the picked players. Pure: the page feeds it the team roster (members' lanes), the
 * group roster (statuses, guests' lanes) and the active trial candidates (trial pools).
 */

import type { TeamMember } from './ipc'
import type { RosterEntry, TrialCandidate } from './trials'
import { fullerRiotId } from './personMatch'
import { buildRoster, playersOfLane, type RosterInputs, type RosterPlayer } from './rosterCore'

export type DraftLane = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'
export const DRAFT_LANES: readonly DraftLane[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
export type LaneStatus = 'starter' | 'sub' | 'trial'

export interface LaneCandidate {
  /** Stable key: `m:<team member id>`, `g:<guest or user id>` (a roster player outside the team) or `t:<trial id>`. */
  key: string
  name: string
  lane: DraftLane
  status: LaneStatus
  /** The team member (pool read from the team roster), or null. */
  memberId: string | null
  /** The trial file whose games give the pool (trial or guest player), or null. */
  trialId: string | null
  /** 11/12: a team member offered in a lane that is not their main one (team games, or added by hand in Champion Pool). */
  offRole?: boolean
}

export interface LineupMemberInput { id: string; displayName: string; role: string; ign?: string | null; tagLine?: string | null; puuid?: string | null }
export interface LineupRosterInput {
  userId?: string | null
  guestId?: string | null
  puuid: string | null
  riotId: string | null
  displayName?: string | null
  /** A guest's or trial's lane (a member's lane is the team member's role). */
  lane?: string | null
  /** The contract's status; when absent (older build), read from the roles. */
  status?: LaneStatus | null
  roles: readonly string[]
  trialId?: string | null
}
export interface LineupTrialInput { id: string; displayName: string; role: string; guestId?: string | null; userId?: string | null; status?: string }

/** A lane's saved pick: a candidate key. */
export type Lineup = Partial<Record<DraftLane, string>>

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()

export function laneOf(role: string | null | undefined): DraftLane | null {
  const r = (role ?? '').toUpperCase()
  if (r === 'MIDDLE') return 'MID'
  if (r === 'BOTTOM') return 'ADC'
  if (r === 'UTILITY') return 'SUPPORT'
  return (DRAFT_LANES as readonly string[]).includes(r) ? (r as DraftLane) : null
}

/**
 * Every lane's players (12/12, DECISIONS « Un seul roster partout »: rosterCore's roster, the same on every screen):
 * the lane's starter, its subs, its trial players; then every other player of the roster, marked off-role, those
 * who also play the lane first (11/12), so the staff can draft with anyone (12/12, the user: « je veux pouvoir faire
 * des drafts avec des personnes différentes »). Each person once; a trial player's file joins their member line.
 */
export function buildLaneCandidates(
  members: readonly LineupMemberInput[],
  roster: readonly LineupRosterInput[],
  trials: readonly LineupTrialInput[],
  /** 11/12: the lanes a member also plays (src/lib/poolRolesCore.ts extraLanesOf); listed there after the lane's own players. */
  extraLanes: (m: LineupMemberInput) => readonly DraftLane[] = () => [],
  /** 12/12: the lane on a player's profile, for a player with no lane set by the staff (rosterCore rule 2). */
  profileLaneOf?: RosterInputs['profileLaneOf'],
): Record<DraftLane, LaneCandidate[]> {
  const r = buildRoster({
    entries: roster.map((e) => ({ ...e, userId: e.userId ?? null, guestId: e.guestId ?? null, displayName: e.displayName ?? e.riotId ?? '', lane: e.lane ?? null, trialId: e.trialId ?? null, status: e.status ?? null, roles: e.roles })) as unknown as RosterEntry[],
    teamMembers: members.map((m) => ({ id: m.id, teamId: '', displayName: m.displayName, role: m.role, ign: m.ign ?? null, tagLine: m.tagLine ?? null, puuid: m.puuid ?? null })) as TeamMember[],
    trials: trials.map((c) => ({ id: c.id, displayName: c.displayName, role: c.role, guestId: c.guestId ?? null, guest: null, userId: c.userId ?? null, status: c.status ?? 'trialing' })) as unknown as TrialCandidate[],
    profileLaneOf,
  })
  const memberById = new Map(members.map((m) => [m.id, m]))
  const candidateOf = (p: RosterPlayer, lane: DraftLane, offRole: boolean): LaneCandidate => ({
    key: p.teamMemberId ? `m:${p.teamMemberId}` : p.trialId && p.id.startsWith('t:') ? `t:${p.trialId}` : `g:${p.guestId ?? p.userId ?? norm(p.name)}`,
    // A member who is also a trial file reads by their full Riot ID (one person, 02/12); a plain member by their name.
    name: p.teamMemberId ? (p.trialId && p.isTrial ? fullerRiotId(p.keys.riotId, memberById.get(p.teamMemberId)?.displayName) : memberById.get(p.teamMemberId)?.displayName) || p.name : p.name, lane, status: p.status, memberId: p.teamMemberId, trialId: p.trialId, ...(offRole ? { offRole: true } : {}),
  })
  const out = Object.fromEntries(DRAFT_LANES.map((l) => [l, [] as LaneCandidate[]])) as Record<DraftLane, LaneCandidate[]>
  for (const line of r.lanes) {
    const lane = line.lane as DraftLane
    out[lane] = playersOfLane(line).map((p) => candidateOf(p, lane, false))
    const others = r.players.filter((p) => p.lane !== lane)
    const plays = (p: RosterPlayer) => { const m = p.teamMemberId ? memberById.get(p.teamMemberId) : undefined; return !!m && extraLanes(m).includes(lane) }
    for (const p of [...others.filter(plays), ...others.filter((p) => !plays(p))]) {
      const c = candidateOf(p, lane, true)
      if (!out[lane].some((x) => x.key === c.key)) out[lane].push(c)
    }
  }
  return out
}

/**
 * The picked players: the staff's saved pick when that player is still in the roster, else the lane's starter, else
 * its sub; a lane with a trial only, or nobody, stays empty (rosterCore rule 4: a trial is placed by the staff only).
 */
export function resolveLineup(candidates: Record<DraftLane, LaneCandidate[]>, saved: Lineup | null | undefined): Record<DraftLane, LaneCandidate | null> {
  return Object.fromEntries(DRAFT_LANES.map((lane) => {
    const list = candidates[lane]
    const s = saved?.[lane]
    const kept = s ? list.find((c) => c.key === s) : undefined
    return [lane, kept ?? list.find((c) => !c.offRole && c.status === 'starter') ?? list.find((c) => !c.offRole && c.status === 'sub') ?? null]
  })) as Record<DraftLane, LaneCandidate | null>
}

/** localStorage key of a draft's lineup (the new, unsaved draft has its own). */
export const lineupStorageKey = (teamId: string, draftId: string | null) => `ascend:draft-lineup:${teamId}:${draftId ?? 'new'}`

export function parseLineup(raw: string | null): Lineup | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as unknown
    if (!v || typeof v !== 'object') return null
    const out: Lineup = {}
    for (const lane of DRAFT_LANES) { const k = (v as Record<string, unknown>)[lane]; if (typeof k === 'string') out[lane] = k }
    return out
  } catch { return null }
}
