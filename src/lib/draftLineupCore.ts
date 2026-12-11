/**
 * Draft Sim · the lineup (DECISIONS 02/12; statuses: docs/contracts/player-status.md). One player per lane, picked among
 * the lane's players (starters, subs, trial players). Default, like the Champion Pool row: the lane's first starter,
 * else its first sub, else its first trial player, so the draft has five players without a click (Chief 02/12). The pools, threats and role
 * guesses of the simulation read the picked players. Pure: the page feeds it the team roster (members' lanes), the
 * group roster (statuses, guests' lanes) and the active trial candidates (trial pools).
 */

import { fullerRiotId, samePerson, type PersonKeys } from './personMatch'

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
export interface LineupTrialInput { id: string; displayName: string; role: string; guestId?: string | null }

/** A lane's saved pick: a candidate key. */
export type Lineup = Partial<Record<DraftLane, string>>

const STATUS_RANK: Record<LaneStatus, number> = { starter: 0, sub: 1, trial: 2 }
const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()

export function laneOf(role: string | null | undefined): DraftLane | null {
  const r = (role ?? '').toUpperCase()
  if (r === 'MIDDLE') return 'MID'
  if (r === 'BOTTOM') return 'ADC'
  if (r === 'UTILITY') return 'SUPPORT'
  return (DRAFT_LANES as readonly string[]).includes(r) ? (r as DraftLane) : null
}

/** The contract's rule: an open trial wins, then starter, then sub; staff who do not play → null. */
function statusOfEntry(e: LineupRosterInput): LaneStatus | null {
  if (e.status !== undefined) return e.status
  if (e.roles.includes('tryout')) return 'trial'
  if (e.roles.includes('starter')) return 'starter'
  if (e.roles.includes('sub')) return 'sub'
  return null
}

function rosterEntryOf(m: LineupMemberInput, roster: readonly LineupRosterInput[]): LineupRosterInput | undefined {
  const riotId = m.ign && m.tagLine ? norm(`${m.ign}#${m.tagLine}`) : ''
  return (m.puuid ? roster.find((r) => r.puuid === m.puuid) : undefined)
    ?? (riotId ? roster.find((r) => norm(r.riotId) === riotId) : undefined)
    ?? roster.find((r) => norm(r.displayName) === norm(m.displayName))
}

/**
 * Every lane's players, starters first, then subs, then trial players; each person once (02/12: a trial player is a
 * team member, a roster line and a trial file at once): the member keeps the pool, the trial file joins it, the label
 * is the fullest Riot ID.
 */
export function buildLaneCandidates(
  members: readonly LineupMemberInput[],
  roster: readonly LineupRosterInput[],
  trials: readonly LineupTrialInput[],
  /** 11/12: the lanes a member also plays (src/lib/poolRolesCore.ts extraLanesOf); listed there after the lane's own players. */
  extraLanes: (m: LineupMemberInput) => readonly DraftLane[] = () => [],
): Record<DraftLane, LaneCandidate[]> {
  const out = Object.fromEntries(DRAFT_LANES.map((l) => [l, [] as LaneCandidate[]])) as Record<DraftLane, LaneCandidate[]>
  const used = new Set<LineupRosterInput>()
  const trialIds = new Set<string>()
  const seen: Array<{ c: LaneCandidate; keys: PersonKeys }> = []
  const find = (keys: PersonKeys) => seen.find((x) => samePerson(x.keys, keys))
  const add = (c: LaneCandidate, keys: PersonKeys) => { out[c.lane].push(c); seen.push({ c, keys }) }
  for (const m of members) {
    const lane = laneOf(m.role)
    if (!lane) continue
    const entry = rosterEntryOf(m, roster)
    if (entry) used.add(entry)
    // No group roster (a team without a group): the team's players count as starters. In a group, a player the
    // roster does not know is a sub, never a starter by default.
    const status = entry ? statusOfEntry(entry) : roster.length === 0 ? 'starter' : 'sub'
    if (!status) continue
    const keys: PersonKeys = { guestId: entry?.guestId ?? null, puuid: m.puuid ?? entry?.puuid ?? null, riotId: (m.ign && m.tagLine ? `${m.ign}#${m.tagLine}` : null) ?? entry?.riotId ?? null, name: m.displayName }
    if (find(keys)) continue
    add({ key: `m:${m.id}`, name: m.displayName, lane, status, memberId: m.id, trialId: entry?.trialId ?? null }, keys)
  }
  for (const e of roster) {
    if (used.has(e)) continue
    const lane = laneOf(e.lane)
    const status = statusOfEntry(e)
    if (!lane || !status) continue
    const trial = trials.find((c) => (e.trialId && c.id === e.trialId) || (e.guestId && c.guestId === e.guestId))
    if (trial) trialIds.add(trial.id)
    const keys: PersonKeys = { guestId: e.guestId ?? null, puuid: e.puuid, riotId: e.riotId, name: e.displayName }
    const same = find(keys)
    // The same person already listed (a member): the trial file joins them, the label takes the full Riot ID.
    if (same) { same.c.trialId ??= trial?.id ?? e.trialId ?? null; same.c.name = fullerRiotId(e.riotId, same.c.name) ?? same.c.name; continue }
    add({ key: `g:${e.guestId ?? e.userId ?? norm(e.displayName)}`, name: e.displayName ?? e.riotId ?? '?', lane, status, memberId: null, trialId: trial?.id ?? e.trialId ?? null }, keys)
  }
  for (const c of trials) {
    const lane = laneOf(c.role)
    if (!lane || trialIds.has(c.id)) continue
    const keys: PersonKeys = { guestId: c.guestId ?? null, name: c.displayName }
    const same = find(keys)
    if (same) { same.c.trialId ??= c.id; continue }
    add({ key: `t:${c.id}`, name: c.displayName, lane, status: 'trial', memberId: null, trialId: c.id }, keys)
  }
  for (const lane of DRAFT_LANES) out[lane].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.name.localeCompare(b.name))
  // 11/12: the members of other lanes who also play this one, after its own players (never picked by default).
  for (const m of members) {
    const main = laneOf(m.role)
    const own = out[main ?? 'TOP'].find((c) => c.key === `m:${m.id}`)
    if (!main || !own) continue
    for (const lane of extraLanes(m)) {
      if (lane === main || out[lane].some((c) => c.key === own.key)) continue
      out[lane].push({ ...own, lane, offRole: true })
    }
  }
  return out
}

/** The picked players: a saved pick when that player is still a candidate of the lane, else the lane's first (starter → sub → trial); null only for a lane with nobody. */
export function resolveLineup(candidates: Record<DraftLane, LaneCandidate[]>, saved: Lineup | null | undefined): Record<DraftLane, LaneCandidate | null> {
  return Object.fromEntries(DRAFT_LANES.map((lane) => {
    const list = candidates[lane]
    const s = saved?.[lane]
    const kept = s ? list.find((c) => c.key === s) : undefined
    // A player of another lane only when picked: an empty lane stays empty.
    return [lane, kept ?? list.find((c) => !c.offRole) ?? null]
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
