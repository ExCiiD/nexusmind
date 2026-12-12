/**
 * The ONE roster of a group (DECISIONS 12/12, the user: « trop incohérents, il y a des joueurs différents dans chaque
 * page »). Every screen that shows « who plays where » (Champion Pool, Coaching › Joueurs, Draft Sim and its
 * Compositions, Stats collectives…) reads this, never its own mix of the local team, the group roster and the trials.
 *
 * Rules (docs/notes/roster-coherent.md):
 *  1. One starter per lane at most. Two starters on a lane: the first (non-trial, then the roster's order) stays
 *     starter, the others read as subs and a conflict is reported (the staff fixes the data).
 *  2. The lane comes from the lineup (the lane the staff set: a guest's lane, a trial's target role, the group team's
 *     lane of a member), else from the player's profile (their main role). Neither: the player has no lane
 *     (`unplaced`), never a lane guessed for them.
 *  3. A trial player is not a starter, unless the staff placed them (roster role `starter`).
 *  4. An empty lane stays empty: nobody from another lane, no trial, no sub of another lane fills it.
 *  5. A person whose trial is closed (rejected or kept files only) and who holds no starter or sub role is not a
 *     player any more, even if an old `tryout` role is left on them.
 *
 * Pure: the screens feed it the group roster (`groupRosterList`), the group's team members (lanes) and the trial
 * files when they can read them.
 */
import type { TeamMember } from './ipc'
import type { RosterEntry, TrialCandidate } from './trials'
import { LANES, laneOf, type Lane } from './roleOrder'
import { isActiveTrial, trialSince } from './trialPoolCore'
import { samePerson, type PersonKeys } from './personMatch'

export type RosterStatus = 'starter' | 'sub' | 'trial'
export type LaneSource = 'lineup' | 'profile'

export interface RosterPlayer {
  /** `u:<userId>`, `g:<guestId>`, `t:<trialId>` or `m:<team member id>` (a team without a group). */
  id: string
  name: string
  lane: Lane | null
  laneSource: LaneSource | null
  status: RosterStatus
  /** An open trial file, even when the staff placed them starter. */
  isTrial: boolean
  userId: string | null
  guestId: string | null
  trialId: string | null
  /** The group team's member (its pool and stats), when there is one. */
  teamMemberId: string | null
  keys: PersonKeys
}

export interface RosterLane {
  lane: Lane
  starter: RosterPlayer | null
  subs: RosterPlayer[]
  trials: RosterPlayer[]
}

export interface RosterConflict {
  kind: 'twoStarters'
  lane: Lane
  kept: string
  demoted: string[]
}

export interface Roster {
  /** Top to Support, always five. */
  lanes: RosterLane[]
  byLane: Record<Lane, RosterLane>
  /** Players with no lane (neither lineup nor profile). */
  unplaced: RosterPlayer[]
  /** Every player, lane order then starter, sub, trial. */
  players: RosterPlayer[]
  conflicts: RosterConflict[]
}

export interface RosterInputs {
  entries: readonly RosterEntry[]
  teamMembers?: readonly TeamMember[]
  trials?: readonly TrialCandidate[]
  /** The lane on the player's profile (their main role), when known. */
  profileLaneOf?: (p: { userId: string | null; riotId: string | null; puuid: string | null }) => string | null | undefined
}

const STATUS_RANK: Record<RosterStatus, number> = { starter: 0, sub: 1, trial: 2 }

const teamMemberKeys = (m: TeamMember): PersonKeys => ({
  puuid: m.puuid ?? null, riotId: m.ign ? (m.tagLine ? `${m.ign}#${m.tagLine}` : m.ign) : null, name: m.displayName,
})
const entryKeys = (e: RosterEntry): PersonKeys => ({ guestId: e.guestId, puuid: e.puuid, riotId: e.riotId, name: e.displayName })
const trialKeys = (c: TrialCandidate): PersonKeys => ({
  guestId: c.guest?.id ?? c.guestId ?? null, puuid: c.guest?.puuid ?? null,
  riotId: c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : null, name: c.displayName,
})

/** The team member of a roster entry: by puuid, then Riot ID, then name (a guest's team line has no guest id). */
function teamMemberOf(e: RosterEntry, members: readonly TeamMember[]): TeamMember | null {
  const k = { ...entryKeys(e), guestId: null }
  return members.find((m) => samePerson(teamMemberKeys(m), k)) ?? null
}

function trialFilesOf(e: RosterEntry, trials: readonly TrialCandidate[]): TrialCandidate[] {
  return trials.filter((c) => (e.trialId && c.id === e.trialId) || (e.guestId && (c.guestId === e.guestId || c.guest?.id === e.guestId))
    || (e.userId && c.userId === e.userId))
}

/** The status of an entry from its roles (rules 3 and 5), or null when it is not a player. */
function statusOf(e: RosterEntry, files: readonly TrialCandidate[]): { status: RosterStatus; isTrial: boolean } | null {
  const roles = e.roles ?? []
  const starter = roles.length ? roles.includes('starter') : e.status === 'starter'
  const sub = roles.length ? roles.includes('sub') : e.status === 'sub'
  const open = files.some(isActiveTrial)
  const tryout = (roles.length ? roles.includes('tryout') : e.status === 'trial') || open
  // Rule 5: an old tryout role left after the trial closed.
  const closed = files.length > 0 && !open
  const isTrial = tryout && !closed
  if (starter) return { status: 'starter', isTrial }
  if (isTrial) return { status: 'trial', isTrial }
  if (sub) return { status: 'sub', isTrial: false }
  return null
}

export function buildRoster({ entries, teamMembers = [], trials = [], profileLaneOf }: RosterInputs): Roster {
  const players: RosterPlayer[] = []
  const usedTrials = new Set<string>()
  const usedMembers = new Set<string>()

  if (entries.length === 0) {
    // A team without a group (or before the roster loads): the team's players, each on their lane.
    for (const m of teamMembers) {
      const lane = laneOf(m.role)
      players.push({
        id: `m:${m.id}`, name: m.displayName, lane, laneSource: lane ? 'lineup' : null, status: 'starter', isTrial: false,
        userId: null, guestId: null, trialId: null, teamMemberId: m.id, keys: teamMemberKeys(m),
      })
    }
  } else {
    for (const e of entries) {
      const files = trialFilesOf(e, trials)
      const st = statusOf(e, files)
      if (!st) continue
      if (players.some((p) => samePerson(p.keys, entryKeys(e)))) continue
      const tm = teamMemberOf(e, teamMembers)
      if (tm) usedMembers.add(tm.id)
      for (const f of files) usedTrials.add(f.id)
      const openFile = files.find(isActiveTrial) ?? null
      // Rule 2: the lane the staff set (guest lane, trial role, the team's lane), else the profile's.
      const lineupLane = laneOf(e.lane) ?? (openFile ? laneOf(openFile.role) : null) ?? laneOf(tm?.role)
      const profileLane = lineupLane ? null : laneOf(profileLaneOf?.({ userId: e.userId, riotId: e.riotId, puuid: e.puuid }))
      players.push({
        id: e.userId ? `u:${e.userId}` : e.guestId ? `g:${e.guestId}` : `m:${tm?.id ?? e.displayName}`,
        name: e.displayName || e.riotId || '?',
        lane: lineupLane ?? profileLane, laneSource: lineupLane ? 'lineup' : profileLane ? 'profile' : null,
        status: st.status, isTrial: st.isTrial,
        userId: e.userId, guestId: e.guestId, trialId: openFile?.id ?? e.trialId ?? null, teamMemberId: tm?.id ?? null,
        keys: entryKeys(e),
      })
    }
  }

  // Open trial files of nobody in the roster (a name-only candidate).
  for (const c of trials) {
    if (usedTrials.has(c.id) || !isActiveTrial(c)) continue
    const keys = trialKeys(c)
    const same = players.find((p) => samePerson(p.keys, keys))
    if (same) { same.trialId ??= c.id; continue }
    const lane = laneOf(c.role)
    const tm = teamMembers.find((m) => !usedMembers.has(m.id) && samePerson(teamMemberKeys(m), { ...keys, guestId: null })) ?? null
    players.push({
      id: `t:${c.id}`, name: c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : c.displayName, lane, laneSource: lane ? 'lineup' : null,
      status: 'trial', isTrial: true, userId: c.userId, guestId: c.guestId ?? c.guest?.id ?? null, trialId: c.id, teamMemberId: tm?.id ?? null, keys,
    })
  }

  // Rule 1: one starter per lane.
  const conflicts: RosterConflict[] = []
  for (const lane of LANES) {
    const starters = players.filter((p) => p.lane === lane && p.status === 'starter')
    if (starters.length < 2) continue
    const kept = starters.find((p) => !p.isTrial) ?? starters[0]
    const demoted = starters.filter((p) => p !== kept)
    for (const p of demoted) p.status = p.isTrial ? 'trial' : 'sub'
    conflicts.push({ kind: 'twoStarters', lane, kept: kept.id, demoted: demoted.map((p) => p.id) })
  }

  const byName = (a: RosterPlayer, b: RosterPlayer) => a.name.localeCompare(b.name)
  // Trials in the trials picker's order: on trial first, most recent first (trialPoolCore.trialsForRole).
  const fileOf = new Map(trials.map((c) => [c.id, c]))
  const trialOrder = (a: RosterPlayer, b: RosterPlayer) => {
    const fa = a.trialId ? fileOf.get(a.trialId) : undefined, fb = b.trialId ? fileOf.get(b.trialId) : undefined
    if (!fa || !fb) return byName(a, b)
    return Number(fa.status !== 'trialing') - Number(fb.status !== 'trialing') || trialSince(fb) - trialSince(fa) || byName(a, b)
  }
  const lanes: RosterLane[] = LANES.map((lane) => {
    const here = players.filter((p) => p.lane === lane)
    return {
      lane,
      starter: here.find((p) => p.status === 'starter') ?? null,
      subs: here.filter((p) => p.status === 'sub').sort(byName),
      trials: here.filter((p) => p.status === 'trial').sort(trialOrder),
    }
  })
  const byLane = Object.fromEntries(lanes.map((l) => [l.lane, l])) as Record<Lane, RosterLane>
  const unplaced = players.filter((p) => !p.lane).sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || byName(a, b))
  const ordered = [...lanes.flatMap((l) => [...(l.starter ? [l.starter] : []), ...l.subs, ...l.trials]), ...unplaced]
  return { lanes, byLane, unplaced, players: ordered, conflicts }
}

/** The player a lane shows by default (rule 4): its starter, else its first sub; a trial or an empty lane → null. */
export function defaultOfLane(l: RosterLane): RosterPlayer | null {
  return l.starter ?? l.subs[0] ?? null
}

/** Everyone who can be placed on a lane, starter first, then subs, then trials (players of the lane only). */
export function playersOfLane(l: RosterLane): RosterPlayer[] {
  return [...(l.starter ? [l.starter] : []), ...l.subs, ...l.trials]
}

/** The roster's player of a team member, if any. */
export function playerOfTeamMember(roster: Roster, memberId: string): RosterPlayer | null {
  return roster.players.find((p) => p.teamMemberId === memberId) ?? null
}

/**
 * 12/12 « Un seul roster partout » (audit beta.5): who the Essais screens show as the lane's starter and subs comes from
 * the group's roster (rosterCore), like Coaching › Joueurs, Champion Pool, Draft Sim and the Lobby. The published team
 * line (team_rosters) stays the stats target (rosterId); its lane and status are replaced by the roster's. A published
 * line the roster does not hold as starter or sub (left the roster, closed trial, another lane's demoted starter) is left
 * out; a roster player with no published line has no stats to compare and is not offered.
 */
export function rosterForCompare<M extends { userId?: string | null; puuid: string | null; ign: string | null; tagLine: string | null; displayName: string; role: string; status: string; scoutingId: string | null }>(
  shared: readonly M[], roster: Roster | null,
): M[] {
  if (!roster || roster.players.length === 0) return [...shared]
  const out: M[] = []
  for (const m of shared) {
    if (m.scoutingId) continue
    const keys = { puuid: m.puuid, riotId: m.ign ? (m.tagLine ? `${m.ign}#${m.tagLine}` : m.ign) : null, name: m.displayName }
    const p = roster.players.find((x) => (m.userId && x.userId === m.userId) || samePerson(x.keys, keys))
    if (!p || !p.lane || (p.status !== 'starter' && p.status !== 'sub')) continue
    out.push({ ...m, role: p.lane, status: p.status === 'starter' ? 'starter' : 'substitute' })
  }
  return out
}
