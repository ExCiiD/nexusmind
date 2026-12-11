// The `state` message: a full snapshot with a version number, filtered by role (spec 8.1).
import { burnedFor, cur, oldBansFor, roleOf, score, teamOfRole, turnTeam } from './machine'
import type { Actor, GameRecord, HistoryEntry, PenaltyFact, Phase, Role, SeriesState } from './machine'
import type { RoomPlayer } from './context'
import { totalGames } from './protocol'
import type { Fearless, Format } from './protocol'
import { other } from './sequence'
import type { Side, Team } from './sequence'

export interface Snapshot {
  type: 'state'
  v: number
  serverTime: number
  tonRole: Role
  phase: Phase
  game: number
  totalGames: number
  options: { format: Format; fearless: Fearless; timerSec: number | null; teamAName: string; teamBName: string; ddragonVersion: string; champions: string[] }
  sides: { A: Side; B: Side }
  step: number
  turn: Team | null
  hover: { A: string | null; B: string | null }
  deadline: number | null
  paused: boolean
  pausedRemaining: number | null
  ready: { A: boolean; B: boolean }
  games: GameRecord[]
  history: HistoryEntry[]
  penalties: { proposed: boolean; active: boolean | null; accept: { A: boolean; B: boolean } }
  /** only the facts the team of this role has to answer */
  pendingPenalties: PenaltyFact[]
  unplayable: { A: { champion: string; game: number }[]; B: { champion: string; game: number }[] }
  oldBans: { A: string[]; B: string[] }
  score: { A: number; B: number }
  needWinner: boolean
  winnerClaim: { by: Team; winner: Team } | null
  /** the result read from the match that would end the series: the holder of A confirms it with `confirmWinner` */
  winnerProposal: { winner: Team } | null
  /** a transfer request, shown to the holder (outgoing) and to its target (incoming) only */
  transfer: { direction: 'out' | 'in'; to?: string; expiresAt: number } | null
  /** members only: the holder has been away long enough for "Prendre la main" */
  holderAway: boolean
  /**
   * The event and team A's players, when known. Everyone gets the kind, the date and team A's names and lanes (what the
   * draft panels show). The event TITLE goes to team A only. Never a Riot ID, never the opponent's players.
   */
  context: { event: { kind: string; startsAt: string; title?: string } | null; teamA: RoomPlayer[] }
  /** holder and members only */
  holderUid?: string
  /** holder only: team A members connected right now (the "Transmettre" list), the holder excluded */
  connectedMembers?: string[]
  allowed: string[]
  /** the filing in the journal: none yet, under way, done (the series is then frozen) */
  record: { status: 'none' | 'pending' | 'done'; autoAt: number | null }
}

export function allowedFor(s: SeriesState, role: Role, uid?: string): string[] {
  const team = teamOfRole(role)
  const a: string[] = []
  if (s.phase === 'recorded') return a
  if (s.phase === 'review') {
    // lanes: each camp its own, the holder both camps. Nothing once the filing is under way.
    const open = s.record.status === 'none'
    if (open && (role === 'holderA' || role === 'captainB')) a.push('lanesFix')
    if (open && role === 'holderA') a.push('recordSeries', 'transferRequest')
    if (role === 'memberA') {
      if (s.transfer && s.transfer.to === uid) a.push('transferAnswer')
      if (s.holderOfflineSince !== null) a.push('takeOver')
    }
    return a
  }
  if (team) {
    if (s.phase === 'ready' && !s.ready[team]) a.push('ready')
    if (s.phase === 'draft' && !s.paused && turnTeam(s) === team) a.push('hover', 'lock')
    if ((s.phase === 'draft' || s.phase === 'grace') && !s.paused) a.push('undo')
    if (s.phase === 'lanes') a.push('lanes', 'lanesDone')
    if (s.phase === 'side' && s.needWinner) a.push('declareWinner', 'confirmWinner')
    if (s.phase === 'side' && !s.needWinner) {
      const prev = s.games[s.game - 2]
      if (prev?.winner && other(prev.winner) === team) a.push('chooseSide')
    }
    if (s.pendingPenalties.some((f) => other(f.against) === team)) a.push('penaltyAnswer')
  }
  if (role === 'holderA') a.push('pause', 'resume', 'nextGame', 'closeSeries', 'revokeLink', 'transferRequest')
  if (role === 'memberA') {
    if (s.transfer && s.transfer.to === uid) a.push('transferAnswer')
    if (s.holderOfflineSince !== null) a.push('takeOver')
  }
  return a
}

export function snapshotFor(s: SeriesState, actor: Actor, now: number, connectedMembers: string[] = []): Snapshot {
  const role = roleOf(s, actor)
  const team = teamOfRole(role)
  const g = cur(s)
  const uid = actor.kind === 'A' ? actor.uid : undefined
  const unplayable = (t: Team) => [...burnedFor(s, t)].map(([champion, game]) => ({ champion, game }))
  let transfer: Snapshot['transfer'] = null
  if (s.transfer) {
    if (role === 'holderA') transfer = { direction: 'out', to: s.transfer.to, expiresAt: s.transfer.expiresAt }
    else if (uid === s.transfer.to) transfer = { direction: 'in', expiresAt: s.transfer.expiresAt }
  }
  const isA = role === 'holderA' || role === 'memberA'
  const snap: Snapshot = {
    type: 'state',
    v: s.v,
    serverTime: now,
    tonRole: role,
    phase: s.phase,
    game: s.game,
    totalGames: totalGames(s.options),
    options: {
      format: s.options.format,
      fearless: s.options.fearless,
      timerSec: s.options.timerSec,
      teamAName: s.options.teamAName,
      teamBName: s.options.teamBName,
      ddragonVersion: s.options.ddragonVersion,
      champions: s.options.champions,
    },
    sides: { A: g.sideA, B: g.sideA === 'blue' ? 'red' : 'blue' },
    step: s.step,
    turn: turnTeam(s),
    hover: s.hover,
    deadline: s.deadline,
    paused: s.paused,
    pausedRemaining: s.pausedRemaining,
    ready: s.ready,
    games: s.games,
    history: s.history,
    penalties: { proposed: s.options.penaltiesProposed, active: s.penaltiesActive, accept: s.acceptPenalties },
    pendingPenalties: team ? s.pendingPenalties.filter((f) => other(f.against) === team) : [],
    unplayable: { A: unplayable('A'), B: unplayable('B') },
    oldBans: { A: oldBansFor(s, 'A'), B: oldBansFor(s, 'B') },
    score: score(s),
    needWinner: s.needWinner,
    winnerClaim: s.winnerClaim,
    winnerProposal: s.winnerProposal && s.phase === 'side' && s.needWinner ? { winner: s.winnerProposal.winner } : null,
    transfer,
    holderAway: role === 'memberA' && s.holderOfflineSince !== null && now - s.holderOfflineSince >= 120_000,
    context: {
      event: s.context?.event ? { kind: s.context.event.kind, startsAt: s.context.event.startsAt, ...(isA ? { title: s.context.event.title } : {}) } : null,
      teamA: s.context?.teamA ?? [],
    },
    allowed: allowedFor(s, role, uid),
    record: { status: s.record.status, autoAt: s.record.status === 'none' ? s.record.autoAt : null },
  }
  if (isA) snap.holderUid = s.holderUid
  if (role === 'holderA') snap.connectedMembers = connectedMembers.filter((u) => u !== s.holderUid)
  return snap
}
