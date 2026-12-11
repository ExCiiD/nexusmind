// The draft state machine (spec 8.1). Pure: no I/O, no clock, no randomness of its own.
//   reduce(state, event, now, rand) -> { state, effects, error? }
// `now` is epoch milliseconds, `rand(n)` returns an integer in [0, n). The caller (room.ts) owns the clock, the
// WebSocket sockets, SQLite and the alarm, and applies the effects.
import type { RoomContext } from './context'
import type { ClientMessage, ErrorCode, SeriesOptions } from './protocol'
import { totalGames } from './protocol'
import { LANES, SEQUENCE, STEP_COUNT, oppositeSide, other } from './sequence'
import type { Side, Team } from './sequence'

/** After the last game: `review` (lanes can be corrected, 5.8), then `recorded` (filed in the journal, frozen). */
export type Phase = 'side' | 'ready' | 'draft' | 'grace' | 'lanes' | 'playing' | 'review' | 'recorded'
export type Role = 'holderA' | 'memberA' | 'captainB' | 'spectator'
/** What a socket proved at `hello`. The effective role is derived from the current holder, so a transfer is instant. */
export type Actor = { kind: 'A'; uid: string } | { kind: 'captainB' } | { kind: 'spectator' }

export const GRACE_MS = 10_000
export const LANES_MS = 30_000
export const MAX_UNDOS = 3
export const TRANSFER_MS = 60_000
export const TAKEOVER_AFTER_MS = 120_000
export const LINK_TTL_MS = 24 * 3600_000
export const ERASE_AFTER_MS = 7 * 24 * 3600_000
export const HISTORY_CAP = 600
/** The series is filed by itself this long after the last game, like the links expire (5.8). */
export const AUTO_RECORD_MS = LINK_TTL_MS
/** A filing that fails on its own is tried again after this, 5 times at most. */
export const RECORD_RETRY_MS = 10 * 60_000
export const RECORD_MAX_ATTEMPTS = 5
/** A filing with no answer after this is given up (the room may have been restarted in between). */
export const RECORD_PENDING_MS = 60_000
/** A game-ended report earlier than this after the lanes phase is ignored: no real game is that short (Cyber L5-2). */
export const MIN_GAME_MS = 2 * 60_000

export interface ActionRecord {
  kind: 'lock' | 'auto' | 'penalty'
  champion: string | null
}

/** What happened around the 20 steps, for the journal: an undo or a penalty skip (6.7). */
export interface GameEvent {
  afterStep: number
  type: 'undo' | 'penalty'
  team: Team
  champion?: string | null
}

export interface GameRecord {
  n: number
  sideA: Side
  actions: (ActionRecord | null)[]
  lanes: { A: string[] | null; B: string[] | null }
  lanesDone: { A: boolean; B: boolean }
  /** the lanes timer ran out before this camp validated: its placement was kept as it was (5.5) */
  lanesUnvalidated: { A: boolean; B: boolean }
  /** the lanes of this camp were last corrected by the holder of A, not by the camp itself (5.8) */
  fixedByA: { A: boolean; B: boolean }
  events: GameEvent[]
  endedAt: number | null
  /** when the lanes phase ended and the game started to be played */
  playingAt: number | null
  winner: Team | null
  matchId: string | null
  undos: { A: number; B: number }
  /** ban ranks (0-4) skipped by a penalty, per team */
  penaltySkips: { A: number[]; B: number[] }
}

export interface PenaltyFact {
  id: string
  game: number
  /** the team that cancelled: the other team decides */
  against: Team
  champion: string | null
  step: number
}

export interface HistoryEntry {
  at: number
  game: number
  kind: 'lock' | 'auto' | 'undo' | 'penaltySkip' | 'penalty' | 'gameEnd' | 'transfer' | 'takeOver' | 'close'
  team?: Team
  step?: number
  champion?: string | null
  text?: string
}

export interface SeriesState {
  v: number
  id: string
  options: SeriesOptions
  createdAt: number
  holderUid: string
  holderOfflineSince: number | null
  phase: Phase
  game: number
  games: GameRecord[]
  step: number
  hover: { A: string | null; B: string | null }
  deadline: number | null
  paused: boolean
  pausedRemaining: number | null
  ready: { A: boolean; B: boolean }
  acceptPenalties: { A: boolean; B: boolean }
  /** null until game 1 starts */
  penaltiesActive: boolean | null
  pendingPenalties: PenaltyFact[]
  /** punishments waiting for the next game, per team */
  debt: { A: number; B: number }
  nextFactId: number
  needWinner: boolean
  winnerClaim: { by: Team; winner: Team } | null
  /**
   * A result that came from the database and would END the series is not applied: it is proposed to the holder of A, who
   * confirms it with one `confirmWinner` (Cyber L5-1). Anyone of the group can write that result, so it never ends a series alone.
   */
  winnerProposal: { game: number; winner: Team } | null
  transfer: { from: string; to: string; expiresAt: number } | null
  history: HistoryEntry[]
  links: { adverse: { hash: string; revoked: boolean }; spectator: { hash: string; revoked: boolean } }
  /** the event and team A's players, as read when the room opened (null when unavailable) */
  context: RoomContext | null
  tokensExpireAt: number
  tokensClosed: boolean
  eraseAt: number
  endedAt: number | null
  seenMatchIds: string[]
  /** filing in the journal (lot 6): none, a call in flight, or done */
  record: { status: 'none' | 'pending' | 'done'; by: 'holder' | 'auto' | null; since: number | null; attempts: number; autoAt: number | null }
}

export type MachineEvent =
  | {
      type: 'msg'
      actor: Actor
      msg: ClientMessage
      /** facts the room established with the Authorizer; the machine never trusts a message for these */
      ctx?: { members?: string[]; reverified?: boolean; newLinkHash?: string }
    }
  | { type: 'alarm' }
  | { type: 'gameEnded'; matchId: string; winner?: Team | null; winnerSide?: Side | null }
  | { type: 'presence'; holderConnected: boolean }
  /** the answer of the journal write the `record` effect started */
  | { type: 'recorded'; ok: boolean }

export type Effect =
  | { kind: 'broadcast' }
  | { kind: 'locked'; game: number; step: number }
  | { kind: 'alarm'; at: number | null }
  | { kind: 'penaltyProposal'; to: Team; factId: string }
  | { kind: 'writeHolder'; uid: string }
  | { kind: 'closeLinks'; link: 'adverse' | 'spectateur' | 'all' }
  | { kind: 'newLink'; link: 'adverse' | 'spectateur' }
  | { kind: 'seriesEnded' }
  /** file the series in the journal of group A (room.ts builds the payload from the state and calls the Edge Function) */
  | { kind: 'record'; by: 'holder' | 'auto' }
  | { kind: 'erase' }

export interface Result {
  state: SeriesState
  effects: Effect[]
  error?: ErrorCode
}

export type RoleLookup = (champion: string) => readonly string[] | undefined
export interface Deps {
  rand: (n: number) => number
  roles?: RoleLookup
}

// ---------------------------------------------------------------- creation

export function createState(id: string, options: SeriesOptions, linkHashes: { adverse: string; spectator: string }, now: number, context: RoomContext | null = null): SeriesState {
  const s: SeriesState = {
    v: 1,
    id,
    options,
    createdAt: now,
    holderUid: options.holderUid,
    holderOfflineSince: null,
    phase: 'ready',
    game: 1,
    games: [newGame(1, options.sideAGame1, { A: 0, B: 0 })],
    step: 0,
    hover: { A: null, B: null },
    deadline: null,
    paused: false,
    pausedRemaining: null,
    ready: { A: false, B: false },
    acceptPenalties: { A: false, B: false },
    penaltiesActive: null,
    pendingPenalties: [],
    debt: { A: 0, B: 0 },
    nextFactId: 1,
    needWinner: false,
    winnerClaim: null,
    winnerProposal: null,
    transfer: null,
    history: [],
    links: { adverse: { hash: linkHashes.adverse, revoked: false }, spectator: { hash: linkHashes.spectator, revoked: false } },
    context,
    tokensExpireAt: now + LINK_TTL_MS,
    tokensClosed: false,
    eraseAt: now + ERASE_AFTER_MS,
    endedAt: null,
    seenMatchIds: [],
    record: { status: 'none', by: null, since: null, attempts: 0, autoAt: null },
  }
  return s
}

function newGame(n: number, sideA: Side, debt: { A: number; B: number }): GameRecord {
  const skips = (d: number): number[] => Array.from({ length: Math.min(5, d) }, (_, i) => 4 - i)
  return {
    n,
    sideA,
    actions: Array.from({ length: STEP_COUNT }, () => null),
    lanes: { A: null, B: null },
    lanesDone: { A: false, B: false },
    lanesUnvalidated: { A: false, B: false },
    fixedByA: { A: false, B: false },
    events: [],
    endedAt: null,
    playingAt: null,
    winner: null,
    matchId: null,
    undos: { A: 0, B: 0 },
    penaltySkips: { A: skips(debt.A), B: skips(debt.B) },
  }
}

// ---------------------------------------------------------------- helpers (also used by snapshot / room)

export function roleOf(s: SeriesState, actor: Actor): Role {
  if (actor.kind === 'A') return actor.uid === s.holderUid ? 'holderA' : 'memberA'
  return actor.kind
}

export const teamOfRole = (r: Role): Team | null => (r === 'holderA' ? 'A' : r === 'captainB' ? 'B' : null)

export const cur = (s: SeriesState): GameRecord => s.games[s.game - 1]

export const teamOnSide = (g: GameRecord, side: Side): Team => (g.sideA === side ? 'A' : 'B')

export const sideOfTeam = (g: GameRecord, t: Team): Side => (t === 'A' ? g.sideA : oppositeSide(g.sideA))

/** The team whose turn it is during the draft phase, else null. */
export function turnTeam(s: SeriesState): Team | null {
  if (s.phase !== 'draft' || s.step >= STEP_COUNT) return null
  return teamOnSide(cur(s), SEQUENCE[s.step].side)
}

export function score(s: SeriesState): { A: number; B: number } {
  const r = { A: 0, B: 0 }
  for (const g of s.games) if (g.winner) r[g.winner]++
  return r
}

export const picksOf = (g: GameRecord, team: Team): string[] => {
  const out: string[] = []
  g.actions.forEach((a, i) => {
    if (a && a.kind !== 'penalty' && a.champion && SEQUENCE[i].type === 'pick' && teamOnSide(g, SEQUENCE[i].side) === team) out.push(a.champion)
  })
  return out
}

export const bansOf = (g: GameRecord, team: Team): string[] => {
  const out: string[] = []
  g.actions.forEach((a, i) => {
    if (a && a.kind !== 'penalty' && a.champion && SEQUENCE[i].type === 'ban' && teamOnSide(g, SEQUENCE[i].side) === team) out.push(a.champion)
  })
  return out
}

/** Champions made unplayable for `team` by the fearless rule: key -> game number that burned it. */
export function burnedFor(s: SeriesState, team: Team): Map<string, number> {
  const m = new Map<string, number>()
  if (s.options.fearless === 'aucun') return m
  for (const g of s.games) {
    if (g.n >= s.game) break
    const teams: Team[] = s.options.fearless === 'complet' ? ['A', 'B'] : [team]
    for (const t of teams) for (const c of picksOf(g, t)) if (!m.has(c)) m.set(c, g.n)
  }
  return m
}

/** Previous games' bans of `team` (still allowed, offered in one click). */
export function oldBansFor(s: SeriesState, team: Team): string[] {
  const out: string[] = []
  for (const g of s.games) {
    if (g.n >= s.game) break
    for (const c of bansOf(g, team)) if (!out.includes(c)) out.push(c)
  }
  return out
}

function unavailableReason(s: SeriesState, champion: string, team: Team): ErrorCode | null {
  if (!s.options.champions.includes(champion)) return 'champion_unavailable'
  for (const a of cur(s).actions) if (a && a.champion === champion) return 'champion_unavailable'
  if (burnedFor(s, team).has(champion)) return 'champion_unavailable'
  return null
}

export function authorizeToken(s: SeriesState, tokenHash: string, now: number): 'captainB' | 'spectator' | null {
  if (now >= s.tokensExpireAt || s.tokensClosed) return null
  const eq = (a: string, b: string) => {
    if (a.length !== b.length) return false
    let d = 0
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
    return d === 0
  }
  let found: 'captainB' | 'spectator' | null = null
  // no early exit: both comparisons always run
  if (eq(s.links.adverse.hash, tokenHash) && !s.links.adverse.revoked) found = 'captainB'
  if (eq(s.links.spectator.hash, tokenHash) && !s.links.spectator.revoked) found = found ?? 'spectator'
  return found
}

/** Lanes prefill: each champion takes its most likely free lane (pick order breaks ties), leftovers fill the gaps. */
export function prefillLanes(picks: string[], roles?: RoleLookup): string[] {
  const out: (string | null)[] = LANES.map(() => null)
  const rest: string[] = []
  for (const c of picks) {
    const lane = (roles?.(c) ?? []).map((r) => LANES.indexOf(r as (typeof LANES)[number])).find((i) => i >= 0 && out[i] === null)
    if (lane === undefined) rest.push(c)
    else out[lane] = c
  }
  for (const c of rest) out[out.indexOf(null)] = c
  return out as string[]
}

export function nextAlarmAt(s: SeriesState): number | null {
  const c: number[] = [s.eraseAt]
  if (!s.paused && s.deadline !== null) c.push(s.deadline)
  if (s.transfer) c.push(s.transfer.expiresAt)
  if (!s.tokensClosed) c.push(s.tokensExpireAt)
  if (s.phase === 'review') {
    if (s.record.status === 'none' && s.record.autoAt !== null) c.push(s.record.autoAt)
    if (s.record.status === 'pending' && s.record.since !== null) c.push(s.record.since + RECORD_PENDING_MS)
  }
  return Math.min(...c)
}

// ---------------------------------------------------------------- reducer

const fail = (s: SeriesState, code: ErrorCode): Result => ({ state: s, effects: [], error: code })

export function reduce(prev: SeriesState, ev: MachineEvent, now: number, rand: (n: number) => number, roles?: RoleLookup): Result {
  const s = structuredClone(prev)
  const fx: Effect[] = []
  const deps: Deps = { rand, roles }
  let err: ErrorCode | null = null

  switch (ev.type) {
    case 'alarm':
      onAlarm(s, now, fx, deps)
      break
    case 'presence':
      if (ev.holderConnected) s.holderOfflineSince = null
      else if (s.holderOfflineSince === null) s.holderOfflineSince = now
      break
    case 'gameEnded':
      err = onGameEnded(s, ev, now, fx)
      break
    case 'recorded':
      onRecorded(s, ev.ok, now)
      break
    case 'msg':
      err = onMessage(s, ev, now, fx, deps)
      break
  }
  if (err) return fail(prev, err)
  if (JSON.stringify(s) === JSON.stringify(prev)) return { state: prev, effects: fx }
  s.v = prev.v + 1
  s.history = s.history.slice(-HISTORY_CAP)
  fx.push({ kind: 'broadcast' }, { kind: 'alarm', at: nextAlarmAt(s) })
  return { state: s, effects: fx }
}

function log(s: SeriesState, now: number, e: Omit<HistoryEntry, 'at' | 'game'>): void {
  s.history.push({ at: now, game: s.game, ...e })
}

const timerMs = (s: SeriesState): number | null => (s.options.timerSec === null ? null : s.options.timerSec * 1000)

/** Skip the steps a penalty removed, then arm the timer of the step reached (or open the grace window). */
function settleStep(s: SeriesState, now: number): void {
  const g = cur(s)
  while (s.step < STEP_COUNT) {
    const slot = SEQUENCE[s.step]
    const team = teamOnSide(g, slot.side)
    if (slot.type === 'ban' && g.penaltySkips[team].includes(slot.index)) {
      g.actions[s.step] = { kind: 'penalty', champion: null }
      g.events.push({ afterStep: s.step, type: 'penalty', team })
      log(s, now, { kind: 'penaltySkip', team, step: s.step })
      s.step++
    } else break
  }
  if (s.step >= STEP_COUNT) {
    s.phase = 'grace'
    s.deadline = now + GRACE_MS
    s.hover = { A: null, B: null }
  } else {
    s.phase = 'draft'
    const t = timerMs(s)
    s.deadline = t === null ? null : now + t
  }
}

function lockAt(s: SeriesState, team: Team, champion: string | null, auto: boolean, now: number, fx: Effect[]): void {
  const g = cur(s)
  g.actions[s.step] = { kind: auto ? 'auto' : 'lock', champion }
  log(s, now, { kind: auto ? 'auto' : 'lock', team, step: s.step, champion })
  fx.push({ kind: 'locked', game: s.game, step: s.step })
  s.hover[team] = null
  s.step++
  settleStep(s, now)
}

function onAlarm(s: SeriesState, now: number, fx: Effect[], deps: Deps): void {
  if (s.transfer && now >= s.transfer.expiresAt) s.transfer = null
  if (s.phase === 'draft' && !s.paused && s.deadline !== null && now >= s.deadline) {
    const team = turnTeam(s)!
    const slot = SEQUENCE[s.step]
    const hovered = s.hover[team]
    if (hovered && unavailableReason(s, hovered, team) === null) lockAt(s, team, hovered, true, now, fx)
    else if (slot.type === 'ban') lockAt(s, team, null, true, now, fx)
    else {
      const free = s.options.champions.filter((c) => unavailableReason(s, c, team) === null)
      lockAt(s, team, free.length ? free[deps.rand(free.length)] : null, true, now, fx)
    }
  } else if (s.phase === 'grace' && s.deadline !== null && now >= s.deadline) {
    const g = cur(s)
    g.lanes.A = prefillLanes(picksOf(g, 'A'), deps.roles)
    g.lanes.B = prefillLanes(picksOf(g, 'B'), deps.roles)
    s.phase = 'lanes'
    s.deadline = s.options.timerSec === null ? null : now + LANES_MS
  } else if (s.phase === 'lanes' && s.deadline !== null && now >= s.deadline) {
    // the placement in progress is kept as it is, and the camp that did not validate is marked (5.8)
    const g = cur(s)
    for (const t of ['A', 'B'] as const) if (!g.lanesDone[t]) g.lanesUnvalidated[t] = true
    toPlaying(s, now)
  } else if (s.phase === 'review') {
    autoRecord(s, now, fx)
  }
  if (!s.tokensClosed && now >= s.tokensExpireAt) {
    s.tokensClosed = true
    fx.push({ kind: 'closeLinks', link: 'all' })
  }
  if (now >= s.eraseAt) fx.push({ kind: 'erase' })
}

function toPlaying(s: SeriesState, now: number): void {
  cur(s).playingAt = now
  s.phase = 'playing'
  s.deadline = null
  s.pendingPenalties = [] // no answer = "Laisser"
}

// ---------------------------------------------------------------- game end, side choice, series end

function isFinished(s: SeriesState): boolean {
  const total = totalGames(s.options)
  if (s.game >= total) return true
  if (s.options.format === 'bo3' || s.options.format === 'bo5') {
    const sc = score(s)
    return Math.max(sc.A, sc.B) >= Math.floor(total / 2) + 1
  }
  return false
}

function endSeries(s: SeriesState, now: number, fx: Effect[]): void {
  s.phase = 'review'
  s.record = { status: 'none', by: null, since: null, attempts: 0, autoAt: now + AUTO_RECORD_MS }
  s.endedAt = now
  s.deadline = null
  s.paused = false
  s.pausedRemaining = null
  s.pendingPenalties = []
  s.transfer = null
  s.tokensExpireAt = now + LINK_TTL_MS
  s.tokensClosed = false
  s.eraseAt = now + ERASE_AFTER_MS
  fx.push({ kind: 'seriesEnded' })
}

function finishGame(s: SeriesState, winner: Team | null, matchId: string | null, now: number, fx: Effect[]): void {
  const g = cur(s)
  g.winner = winner
  g.matchId = matchId
  g.endedAt = now
  log(s, now, { kind: 'gameEnd', text: winner ? `winner ${winner}` : 'winner unknown' })
  s.tokensExpireAt = now + LINK_TTL_MS
  s.tokensClosed = false
  if (isFinished(s)) return endSeries(s, now, fx)
  s.game++
  s.games.push(newGame(s.game, oppositeSide(g.sideA), s.debt))
  s.debt = { A: 0, B: 0 }
  s.step = 0
  s.hover = { A: null, B: null }
  s.ready = { A: false, B: false }
  s.deadline = null
  s.phase = 'side'
  s.needWinner = winner === null
  s.winnerClaim = null
}

/** Bo3 and Bo5 stop at the majority of games (the free format plays them all). */
function clinched(s: SeriesState): boolean {
  if (s.options.format !== 'bo3' && s.options.format !== 'bo5') return false
  const sc = score(s)
  return Math.max(sc.A, sc.B) >= Math.floor(totalGames(s.options) / 2) + 1
}

/** The winner of the game before the one now waiting for its side choice becomes known. It can end the series. */
function settlePrevWinner(s: SeriesState, winner: Team, now: number, fx: Effect[]): void {
  s.games[s.game - 2].winner = winner
  s.winnerClaim = null
  s.winnerProposal = null
  s.needWinner = false
  if (clinched(s)) {
    s.games.pop() // the next game will not be played
    s.game--
    s.phase = 'playing'
    endSeries(s, now, fx)
  }
}

/** Would this winner for the game just played decide a Bo3 or a Bo5 (not its last possible game)? */
function wouldClinch(s: SeriesState, gameN: number, winner: Team): boolean {
  if (s.options.format !== 'bo3' && s.options.format !== 'bo5') return false
  if (gameN >= totalGames(s.options)) return false
  const sc = score(s)
  if (s.games[gameN - 1]?.winner) sc[s.games[gameN - 1].winner!]--
  sc[winner]++
  return sc[winner] >= Math.floor(totalGames(s.options) / 2) + 1
}

function winnerOf(s: SeriesState, g: GameRecord, ev: Extract<MachineEvent, { type: 'gameEnded' }>): Team | null {
  return ev.winner ?? (ev.winnerSide ? (g.sideA === ev.winnerSide ? 'A' : 'B') : null)
}

function onGameEnded(s: SeriesState, ev: Extract<MachineEvent, { type: 'gameEnded' }>, now: number, fx: Effect[]): ErrorCode | null {
  if (s.seenMatchIds.includes(ev.matchId)) {
    // A duplicate report has no effect. One exception: the result of a game that was filed without it (the fetched match
    // arrives after the game was filed) is taken while the room still waits for it.
    const idx = s.games.findIndex((x) => x.matchId === ev.matchId)
    const g = s.games[idx]
    const winner = g ? winnerOf(s, g, ev) : null
    if (!g || g.winner !== null || winner === null) return null
    if (s.phase === 'side' && s.needWinner && idx === s.game - 2) {
      if (wouldClinch(s, g.n, winner)) s.winnerProposal = { game: g.n, winner } // to confirm (L5-1)
      else settlePrevWinner(s, winner, now, fx)
    }
    else if (s.phase === 'review' && s.record.status === 'none' && idx === s.game - 1) g.winner = winner
    return null
  }
  if (s.phase === 'review' || s.phase === 'recorded') return 'series_ended'
  if (s.phase !== 'playing') return 'bad_phase'
  const g = cur(s)
  if (g.playingAt !== null && now - g.playingAt < MIN_GAME_MS) return null // too early to be true (L5-2): ignored, not remembered
  s.seenMatchIds.push(ev.matchId)
  const w = winnerOf(s, g, ev)
  if (w && wouldClinch(s, g.n, w)) {
    // a result from the database that would end the series waits for the holder's click (L5-1)
    finishGame(s, null, ev.matchId, now, fx)
    s.winnerProposal = { game: g.n, winner: w }
    return null
  }
  finishGame(s, w, ev.matchId, now, fx)
  return null
}

// ---------------------------------------------------------------- filing in the journal (lot 6)

/** 24 h after the last game the series files itself, if the holder did not (5.8). */
function autoRecord(s: SeriesState, now: number, fx: Effect[]): void {
  if (s.record.status === 'pending' && s.record.since !== null && now >= s.record.since + RECORD_PENDING_MS) {
    // no answer: the call is given up (the filing itself is refused twice by the database, so trying again is safe)
    s.record.status = 'none'
    s.record.since = null
    s.record.attempts++
    s.record.autoAt = s.record.attempts < RECORD_MAX_ATTEMPTS ? now + RECORD_RETRY_MS : null
  }
  if (s.record.status === 'none' && s.record.autoAt !== null && now >= s.record.autoAt) {
    s.record = { ...s.record, status: 'pending', by: 'auto', since: now, autoAt: null }
    fx.push({ kind: 'record', by: 'auto' })
  }
}

/** The answer of the journal write. A success freezes the series, a failure puts it back (the auto filing tries again). */
function onRecorded(s: SeriesState, ok: boolean, now: number): void {
  if (s.phase !== 'review' || s.record.status !== 'pending') return
  if (ok) {
    s.phase = 'recorded'
    s.record = { ...s.record, status: 'done', since: null, autoAt: null }
    return
  }
  const attempts = s.record.attempts + 1
  s.record = { status: 'none', by: s.record.by, since: null, attempts, autoAt: attempts < RECORD_MAX_ATTEMPTS ? now + RECORD_RETRY_MS : null }
}

// ---------------------------------------------------------------- messages

function onMessage(s: SeriesState, ev: Extract<MachineEvent, { type: 'msg' }>, now: number, fx: Effect[], deps: Deps): ErrorCode | null {
  const { msg, actor } = ev
  const role = roleOf(s, actor)
  const team = teamOfRole(role)
  // After the last game only the review, the filing and the hand-over are left (5.8).
  if (s.phase === 'review' || s.phase === 'recorded') {
    const left: string[] = s.phase === 'review' ? ['lanesFix', 'recordSeries', 'transferRequest', 'transferAnswer', 'takeOver'] : ['recordSeries', 'lanesFix']
    if (!left.includes(msg.type)) return 'series_ended'
  }
  const g = cur(s)

  switch (msg.type) {
    case 'hello':
      return 'bad_message'

    case 'ready': {
      if (!team) return 'forbidden'
      if (s.phase !== 'ready') return 'bad_phase'
      s.ready[team] = true
      if (s.game === 1) s.acceptPenalties[team] = msg.acceptPenalties === true
      if (s.ready.A && s.ready.B) {
        if (s.game === 1) s.penaltiesActive = s.options.penaltiesProposed && s.acceptPenalties.A && s.acceptPenalties.B
        s.step = 0
        s.hover = { A: null, B: null }
        settleStep(s, now)
      }
      return null
    }

    case 'hover': {
      if (!team) return 'forbidden'
      if (s.phase !== 'draft') return 'bad_phase'
      if (s.paused) return 'paused'
      if (turnTeam(s) !== team) return 'not_your_turn'
      if (unavailableReason(s, msg.champion, team)) return 'champion_unavailable'
      s.hover[team] = msg.champion
      return null
    }

    case 'lock': {
      if (!team) return 'forbidden'
      if (s.phase !== 'draft') return 'bad_phase'
      if (s.paused) return 'paused'
      if (turnTeam(s) !== team) return 'not_your_turn'
      const h = s.hover[team]
      if (!h) return 'no_hover'
      if (unavailableReason(s, h, team)) return 'champion_unavailable'
      lockAt(s, team, h, false, now, fx)
      return null
    }

    case 'undo': {
      if (!team) return 'forbidden'
      if (s.phase !== 'draft' && s.phase !== 'grace') return 'bad_phase'
      if (s.paused) return 'paused'
      let last = -1
      for (let i = s.step - 1; i >= 0; i--) {
        const a = g.actions[i]
        if (a && a.kind !== 'penalty') {
          last = i
          break
        }
      }
      if (last < 0) return 'nothing_to_undo'
      const owner = teamOnSide(g, SEQUENCE[last].side)
      if (owner !== team) return 'forbidden'
      if (g.undos[team] >= MAX_UNDOS) return 'undo_limit'
      const undone = g.actions[last]!
      g.undos[team]++
      for (let i = last; i < STEP_COUNT; i++) g.actions[i] = null
      s.step = last
      s.hover = { A: null, B: null }
      s.phase = 'draft'
      const t = timerMs(s)
      s.deadline = t === null ? null : now + t
      g.events.push({ afterStep: last, type: 'undo', team, champion: undone.champion })
      log(s, now, { kind: 'undo', team, step: last, champion: undone.champion })
      if (s.penaltiesActive === true) {
        const f: PenaltyFact = { id: `f${s.nextFactId++}`, game: s.game, against: team, champion: undone.champion, step: last }
        s.pendingPenalties.push(f)
        fx.push({ kind: 'penaltyProposal', to: other(team), factId: f.id })
      }
      return null
    }

    case 'penaltyAnswer': {
      if (!team) return 'forbidden'
      const f = s.pendingPenalties.find((p) => p.id === msg.faitId)
      if (!f) return 'unknown_fact'
      if (other(f.against) !== team) return 'forbidden'
      s.pendingPenalties = s.pendingPenalties.filter((p) => p.id !== f.id)
      if (!msg.punir) return null
      if (s.game >= totalGames(s.options)) {
        log(s, now, { kind: 'penalty', team: f.against, text: 'noted, last game' })
      } else {
        s.debt[f.against] = Math.min(5, s.debt[f.against] + 1)
        log(s, now, { kind: 'penalty', team: f.against, text: `-1 ban in G${s.game + 1}` })
      }
      return null
    }

    case 'chooseSide': {
      if (!team) return 'forbidden'
      if (s.phase !== 'side' || s.needWinner) return 'bad_phase'
      const prev = s.games[s.game - 2]
      const loser = other(prev.winner!)
      if (team !== loser) return 'not_loser'
      g.sideA = team === 'A' ? msg.side : oppositeSide(msg.side)
      s.phase = 'ready'
      return null
    }

    case 'declareWinner': {
      if (!team) return 'forbidden'
      if (s.phase !== 'side' || !s.needWinner) return 'bad_phase'
      s.winnerClaim = { by: team, winner: msg.winner }
      return null
    }

    case 'confirmWinner': {
      if (!team) return 'forbidden'
      if (s.phase !== 'side' || !s.needWinner) return 'bad_phase'
      if (s.winnerProposal && role === 'holderA' && (!s.winnerClaim || s.winnerClaim.by === team)) {
        // the one click that confirms the result read from the match (a claim of the other camp comes first)
        settlePrevWinner(s, s.winnerProposal.winner, now, fx)
        return null
      }
      if (!s.winnerClaim) return 'bad_phase'
      if (s.winnerClaim.by === team) return 'forbidden'
      settlePrevWinner(s, s.winnerClaim.winner, now, fx)
      return null
    }

    case 'lanes': {
      if (!team) return 'forbidden'
      if (s.phase !== 'lanes' || g.lanesDone[team]) return 'bad_phase'
      const picks = picksOf(g, team)
      const ok = msg.ordre.length === picks.length && new Set(msg.ordre).size === picks.length && msg.ordre.every((c) => picks.includes(c))
      if (!ok) return 'bad_lanes'
      g.lanes[team] = [...msg.ordre]
      return null
    }

    case 'lanesDone': {
      if (!team) return 'forbidden'
      if (s.phase !== 'lanes') return 'bad_phase'
      g.lanesDone[team] = true
      if (g.lanesDone.A && g.lanesDone.B) toPlaying(s, now)
      return null
    }

    case 'lanesFix': {
      if (s.phase === 'recorded') return 'already_recorded'
      if (s.phase !== 'review' || s.record.status !== 'none') return 'bad_phase'
      // each camp its own lanes, the holder of A both camps, nobody else
      if (role !== 'holderA' && !(role === 'captainB' && msg.camp === 'B')) return 'forbidden'
      const target = s.games[msg.game - 1]
      if (!target || !target.lanes[msg.camp]) return 'bad_phase'
      const picks = picksOf(target, msg.camp)
      const ok = msg.ordre.length === picks.length && new Set(msg.ordre).size === picks.length && msg.ordre.every((c) => picks.includes(c))
      if (!ok) return 'bad_lanes'
      target.lanes[msg.camp] = [...msg.ordre]
      target.lanesUnvalidated[msg.camp] = false
      target.fixedByA[msg.camp] = role === 'holderA' && msg.camp === 'B'
      return null
    }

    case 'recordSeries': {
      if (role !== 'holderA') return 'forbidden'
      // a second request, while the first is in flight or after the filing, has no effect
      if (s.phase !== 'review' || s.record.status !== 'none') return null
      s.record = { ...s.record, status: 'pending', by: 'holder', since: now, autoAt: null }
      fx.push({ kind: 'record', by: 'holder' })
      return null
    }

    case 'pause': {
      if (role !== 'holderA') return 'forbidden'
      if (s.phase !== 'draft' || s.paused) return 'bad_phase'
      s.paused = true
      s.pausedRemaining = s.deadline === null ? null : Math.max(0, s.deadline - now)
      s.deadline = null
      return null
    }

    case 'resume': {
      if (role !== 'holderA') return 'forbidden'
      if (!s.paused) return 'bad_phase'
      s.paused = false
      s.deadline = s.pausedRemaining === null ? null : now + s.pausedRemaining
      s.pausedRemaining = null
      return null
    }

    case 'nextGame': {
      if (role !== 'holderA') return 'forbidden'
      if (s.phase !== 'playing') return 'bad_phase'
      finishGame(s, null, null, now, fx)
      return null
    }

    case 'closeSeries': {
      if (role !== 'holderA') return 'forbidden'
      log(s, now, { kind: 'close' })
      endSeries(s, now, fx)
      return null
    }

    case 'revokeLink': {
      if (role !== 'holderA') return 'forbidden'
      const hash = ev.ctx?.newLinkHash
      if (!hash) return 'bad_field'
      const key = msg.link === 'adverse' ? 'adverse' : 'spectator'
      s.links[key] = { hash, revoked: false }
      fx.push({ kind: 'closeLinks', link: msg.link }, { kind: 'newLink', link: msg.link })
      return null
    }

    case 'transferRequest': {
      if (role !== 'holderA') return 'forbidden'
      if (msg.uid === s.holderUid || !(ev.ctx?.members ?? []).includes(msg.uid)) return 'transfer_refused'
      s.transfer = { from: s.holderUid, to: msg.uid, expiresAt: now + TRANSFER_MS }
      return null
    }

    case 'transferAnswer': {
      if (actor.kind !== 'A' || !s.transfer || s.transfer.to !== actor.uid) return 'forbidden'
      if (!msg.accepter) {
        s.transfer = null
        return null
      }
      if (now >= s.transfer.expiresAt) return 'transfer_refused'
      if (ev.ctx?.reverified !== true || s.transfer.from !== s.holderUid) return 'transfer_not_verified'
      s.holderUid = actor.uid
      s.holderOfflineSince = null
      s.transfer = null
      log(s, now, { kind: 'transfer', text: 'transfer accepted' })
      fx.push({ kind: 'writeHolder', uid: actor.uid })
      return null
    }

    case 'takeOver': {
      if (role !== 'memberA' || actor.kind !== 'A') return 'forbidden'
      if (s.holderOfflineSince === null || now - s.holderOfflineSince < TAKEOVER_AFTER_MS) return 'takeover_too_early'
      if (ev.ctx?.reverified !== true) return 'transfer_not_verified'
      s.holderUid = actor.uid
      s.holderOfflineSince = null
      s.transfer = null
      log(s, now, { kind: 'takeOver', text: 'holder took over' })
      fx.push({ kind: 'writeHolder', uid: actor.uid })
      return null
    }
  }
  void deps
  return 'bad_message'
}
