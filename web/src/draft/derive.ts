// Pure helpers of the draft room: what a snapshot means for the screen. No React, no clock of its own (tests inject `now`).
import type { GameRecord } from '../../../cloudflare/draft-room/src/machine'
import { LANES, SEQUENCE, STEP_COUNT } from '../../../cloudflare/draft-room/src/sequence'
import type { Side, Team } from '../../../cloudflare/draft-room/src/sequence'
import type { Snapshot } from './client'

export { LANES, SEQUENCE, STEP_COUNT }
export type { Side, Team }

export const MAX_UNDOS = 3
export const other = (t: Team): Team => (t === 'A' ? 'B' : 'A')

/** The team a role acts for; the members and the spectators only watch. */
export function myTeam(s: Snapshot): Team | null {
  return s.tonRole === 'holderA' ? 'A' : s.tonRole === 'captainB' ? 'B' : null
}

export const sideOf = (s: Snapshot, t: Team): Side => s.sides[t]
export const teamOnSide = (s: Snapshot, side: Side): Team => (s.sides.A === side ? 'A' : 'B')

export type SlotState = 'done' | 'cur' | 'wait' | 'skip'
export interface Slot {
  /** global step 0-19 */
  step: number
  /** rank 1-5 within the team's bans or picks */
  rank: number
  champion: string | null
  /** the champion hovered (not validated) on the current step */
  hover: string | null
  state: SlotState
  auto: boolean
}

export function curGame(s: Snapshot): GameRecord {
  return s.games[s.game - 1]
}

/** The five ban slots and the five pick slots of a team in the current game, in step order. */
export function slotsOf(s: Snapshot, team: Team, game: GameRecord = curGame(s)): { bans: Slot[]; picks: Slot[] } {
  const side = game.sideA === 'blue' ? (team === 'A' ? 'blue' : 'red') : team === 'A' ? 'red' : 'blue'
  const bans: Slot[] = []
  const picks: Slot[] = []
  const live = game.n === s.game
  SEQUENCE.forEach((st, i) => {
    if (st.side !== side) return
    const a = game.actions[i]
    const isCur = live && s.phase === 'draft' && s.step === i
    const slot: Slot = {
      step: i,
      rank: st.index + 1,
      champion: a?.champion ?? null,
      hover: isCur ? s.hover[team] : null,
      state: a ? (a.kind === 'penalty' ? 'skip' : 'done') : isCur ? 'cur' : 'wait',
      auto: a?.kind === 'auto',
    }
    ;(st.type === 'ban' ? bans : picks).push(slot)
  })
  return { bans, picks }
}

/** Header of the centre block: phase of the draft, rank of the step. */
export function stepInfo(step: number): { type: 'ban' | 'pick'; phase: 1 | 2; rank: number } | null {
  const st = SEQUENCE[step]
  if (!st) return null
  return { type: st.type, phase: st.order <= 12 ? 1 : 2, rank: st.index + 1 }
}

/** Milliseconds left on the current step, from the server's deadline (the clock offset makes a skewed PC right). */
export function remainingMs(s: Snapshot, now: number, offset: number): number | null {
  if (s.paused) return s.pausedRemaining
  if (s.deadline === null) return null
  return Math.max(0, s.deadline - (now + offset))
}

export function clockText(ms: number | null): string {
  if (ms === null) return '--:--'
  const t = Math.ceil(ms / 1000)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/** The last validated action of the game that is not a penalty skip: the one an undo would take back. */
export function lastActionStep(g: GameRecord): number {
  for (let i = STEP_COUNT - 1; i >= 0; i--) {
    const a = g.actions[i]
    if (a && a.kind !== 'penalty') return i
  }
  return -1
}

/** Can this connection cancel (the server decides in the end): its team owns the last action, within the limit. */
export function canUndo(s: Snapshot): boolean {
  const team = myTeam(s)
  if (!team || !s.allowed.includes('undo')) return false
  const g = curGame(s)
  const last = lastActionStep(g)
  if (last < 0) return false
  if (teamOnSide(s, SEQUENCE[last].side) !== team) return false
  return g.undos[team] < MAX_UNDOS
}

export function undosLeft(s: Snapshot, team: Team): number {
  return Math.max(0, MAX_UNDOS - curGame(s).undos[team])
}

export type ChampionStatus =
  | { kind: 'banned'; team: Team }
  | { kind: 'picked'; team: Team }
  | { kind: 'burned'; game: number }

/** Where a champion stands for the team on turn (the fearless rule is per team in the soft variant). */
export function championStatusMap(s: Snapshot, forTeam: Team): Map<string, ChampionStatus> {
  const m = new Map<string, ChampionStatus>()
  for (const u of s.unplayable[forTeam]) m.set(u.champion, { kind: 'burned', game: u.game })
  const g = curGame(s)
  g.actions.forEach((a, i) => {
    if (!a || !a.champion) return
    const st = SEQUENCE[i]
    const team = teamOnSide(s, st.side)
    m.set(a.champion, st.type === 'ban' ? { kind: 'banned', team } : { kind: 'picked', team })
  })
  return m
}

/** The champions a team picked in a game, in lane order when the lanes were placed, else in pick order. */
export function picksOfGame(g: GameRecord, team: Team): string[] {
  const placed = g.lanes[team]
  if (placed && placed.length === 5) return placed
  const out: string[] = []
  g.actions.forEach((a, i) => {
    if (a && a.kind !== 'penalty' && a.champion && SEQUENCE[i].type === 'pick' && (g.sideA === SEQUENCE[i].side) === (team === 'A')) out.push(a.champion)
  })
  return out
}

export interface RecapGame { n: number; sideA: Side; A: string[]; B: string[] }

/** One entry per previous game with its picks (unplayable for both teams in the full fearless, per team in the soft). */
export function recapGames(s: Snapshot, all = false): RecapGame[] {
  if (s.options.fearless === 'aucun' && !all) return []
  return s.games.filter((g) => (all ? g.actions.some(Boolean) : g.n < s.game)).map((g) => ({ n: g.n, sideA: g.sideA, A: picksOfGame(g, 'A'), B: picksOfGame(g, 'B') }))
}

export interface LaneRecapEntry { champion: string; team: Team; game: number; side: Side }
export interface LaneRecap { lane: (typeof LANES)[number]; entries: LaneRecapEntry[] }

/**
 * The unplayable champions grouped by lane ("Series ban" model): for each of the 5 lanes, the champions both teams played
 * there in the previous games. The lane is the one the team placed at the end of the game; a game whose lanes were not
 * validated is read from what is recorded (the server fills the lanes at the end of the draft), and failing that from the
 * likely lane of each champion.
 */
export function recapByLane(s: Snapshot, rolesOf: (champion: string) => readonly string[], all = false): LaneRecap[] {
  const out: LaneRecap[] = LANES.map((lane) => ({ lane, entries: [] }))
  for (const r of recapGames(s, all)) {
    for (const team of ['A', 'B'] as const) {
      const picks = r[team]
      const order = picks.length === 5 && !s.games[r.n - 1].lanes[team] ? prefillLanes(picks, rolesOf) : picks
      const side: Side = team === 'A' ? r.sideA : r.sideA === 'blue' ? 'red' : 'blue'
      order.forEach((champion, i) => { if (i < 5) out[i].entries.push({ champion, team, game: r.n, side }) })
    }
  }
  return out
}

export interface LaneColumn { game: number; A: LaneRecapEntry | null; B: LaneRecapEntry | null }

/** The same data, one column per game in each lane: team A's champion on top, team B's below. Games only ever add columns. */
export function recapColumns(s: Snapshot, rolesOf: (champion: string) => readonly string[], all = false): { lane: (typeof LANES)[number]; cols: LaneColumn[] }[] {
  return recapByLane(s, rolesOf, all).map((g) => {
    const games = [...new Set(g.entries.map((e) => e.game))].sort((a, b) => a - b)
    return { lane: g.lane, cols: games.map((n) => ({ game: n, A: g.entries.find((e) => e.game === n && e.team === 'A') ?? null, B: g.entries.find((e) => e.game === n && e.team === 'B') ?? null })) }
  })
}

/** The lanes a team has placed so far (the server prefills them when the phase opens). */
export function lanesOf(s: Snapshot, team: Team): (string | null)[] {
  return curGame(s).lanes[team] ?? [null, null, null, null, null]
}

/** Prefill by the most likely lane of each champion (pick order breaks ties), like the spec 5.5. */
export function prefillLanes(picks: string[], rolesOf: (champion: string) => readonly string[]): string[] {
  const out: (string | null)[] = LANES.map(() => null)
  const rest: string[] = []
  for (const c of picks) {
    const lane = rolesOf(c).map((r) => LANES.indexOf(r as (typeof LANES)[number])).find((i) => i >= 0 && out[i] === null)
    if (lane === undefined) rest.push(c)
    else out[lane] = c
  }
  for (const c of rest) out[out.indexOf(null)] = c
  return out as string[]
}

/** Swaps two lanes (a drop on an occupied lane exchanges them); out-of-range or identical indexes change nothing. */
export function swapLanes<T>(order: readonly T[], from: number, to: number): T[] {
  const next = [...order]
  if (from === to || from < 0 || to < 0 || from >= next.length || to >= next.length) return next
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}

/** The loser of the previous game (the one who picks the side), null when unknown or in game 1. */
export function sideChooser(s: Snapshot): Team | null {
  if (s.game < 2) return null
  const prev = s.games[s.game - 2]
  return prev?.winner ? other(prev.winner) : null
}

/** The recap of the previous games is grouped (one chip per game, the detail of one game at a time) from 3 games on. */
export const RECAP_GROUP_FROM = 3

/** `-1 ban in G3` → 3, or null for « noted, last game ». */
export function penaltyTargetGame(text: string): number | null {
  const m = /-1 ban in G(\d+)/.exec(text)
  return m ? Number(m[1]) : null
}

export function penaltyResults(s: Snapshot): { team: Team; game: number | null }[] {
  return s.history.filter((h) => h.kind === 'penalty' && h.team).map((h) => ({ team: h.team as Team, game: penaltyTargetGame(h.text ?? '') }))
}

/** The series is over: after the last game the room is in its review (lanes may be corrected) or recorded in the journal. */
export const isOver = (s: Snapshot): boolean => s.phase === 'review' || s.phase === 'recorded'
