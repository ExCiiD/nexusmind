// Test helpers for the draft state machine (not bundled into the worker).
import { createTestAuthorizer } from '../src/auth'
import { createState, reduce, turnTeam } from '../src/machine'
import type { Actor, MachineEvent, Result, SeriesState } from '../src/machine'
import type { ClientMessage, SeriesOptions } from '../src/protocol'
import type { Team } from '../src/sequence'

export const T0 = 1_800_000_000_000
export const CHAMPS = Array.from({ length: 160 }, (_, i) => `Champ${String(i).padStart(3, '0')}`)

export const holder: Actor = { kind: 'A', uid: 'holder1' }
export const member: Actor = { kind: 'A', uid: 'member1' }
export const member2: Actor = { kind: 'A', uid: 'member2' }
export const capB: Actor = { kind: 'captainB' }
export const spec: Actor = { kind: 'spectator' }

export const auth = createTestAuthorizer({ members: ['holder1', 'member1', 'member2'], invalid: ['expired1'] })

export function opts(over: Partial<SeriesOptions> = {}): SeriesOptions {
  return {
    format: 'bo3',
    fearless: 'complet',
    timerSec: 30,
    penaltiesProposed: false,
    sideAGame1: 'blue',
    teamAName: 'Ascend',
    teamBName: 'Rivals',
    holderUid: 'holder1',
    champions: CHAMPS,
    ddragonVersion: '16.1.1',
    ...over,
  }
}

export const fresh = (over: Partial<SeriesOptions> = {}, now = T0): SeriesState => createState('series12345', opts(over), { adverse: 'hashB', spectator: 'hashS' }, now)

export const rand0 = (_n: number): number => 0

type Ctx = Extract<MachineEvent, { type: 'msg' }>['ctx']

/** Send one message; returns the result. */
export function send(s: SeriesState, actor: Actor, msg: ClientMessage, now = T0, ctx?: Ctx, rand = rand0): Result {
  return reduce(s, { type: 'msg', actor, msg, ctx }, now, rand)
}

/** Send and require success; returns the new state. */
export function ok(s: SeriesState, actor: Actor, msg: ClientMessage, now = T0, ctx?: Ctx): SeriesState {
  const r = send(s, actor, msg, now, ctx)
  if (r.error) throw new Error(`${msg.type} refused: ${r.error}`)
  return r.state
}

export const actorOf = (t: Team): Actor => (t === 'A' ? holder : capB)

export function readyUp(s: SeriesState, now = T0, accept?: { A: boolean; B: boolean }): SeriesState {
  s = ok(s, holder, { type: 'ready', ...(accept ? { acceptPenalties: accept.A } : {}) }, now)
  return ok(s, capB, { type: 'ready', ...(accept ? { acceptPenalties: accept.B } : {}) }, now)
}

/** Hover + lock a champion for whichever team is on turn. */
export function nextAction(s: SeriesState, champion: string, now = T0): SeriesState {
  const t = turnTeam(s)!
  s = ok(s, actorOf(t), { type: 'hover', champion }, now)
  return ok(s, actorOf(t), { type: 'lock' }, now)
}

/** Play steps until `s.step === upTo` (default 20), taking unused champions from CHAMPS starting at `from`. */
export function draftTo(s: SeriesState, upTo = 20, from = 0, now = T0): SeriesState {
  let i = from
  while (s.phase === 'draft' && s.step < upTo) s = nextAction(s, CHAMPS[i++], now)
  return s
}

/** From ready to the end of lanes (20 steps, grace, lanes validated by both teams): the game is then being played. */
export function fullDraft(s: SeriesState, from = 0, now = T0): SeriesState {
  s = readyUp(s, now)
  s = draftTo(s, 20, from, now)
  s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state // grace -> lanes
  s = ok(s, holder, { type: 'lanesDone' }, now)
  return ok(s, capB, { type: 'lanesDone' }, now)
}
