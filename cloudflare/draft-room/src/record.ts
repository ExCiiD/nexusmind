// What the room sends to the journal when a series is filed (lot 6, spec 5.8 and 6.7). Pure: the state in, the payload of
// the RPC public.record_draft_series out. Team A is "us" (the group that opened the series), team B "them".
import type { GameRecord, SeriesState } from './machine'
import { LANES, SEQUENCE, STEP_COUNT } from './sequence'
import type { Team } from './sequence'

export interface RecordAction {
  step: number
  kind: 'ban' | 'pick'
  team: 'us' | 'them'
  side: 'blue' | 'red'
  champion: string | null
  auto: boolean
  lane?: string
}

export interface RecordEvent {
  after_step: number
  type: 'undo' | 'penalty'
  team: 'us' | 'them'
  champion?: string | null
}

export interface RecordGame {
  n: number
  sideA: 'blue' | 'red'
  winner: Team | null
  matchId: string | null
  endedAt: string | null
  patch: string | null
  lanes: { A: string[]; B: string[] }
  actions: { actions: RecordAction[]; events: RecordEvent[] }
  notes: string | null
}

export interface RecordPayload {
  seriesId: string
  games: RecordGame[]
}

const us = (t: Team): 'us' | 'them' => (t === 'A' ? 'us' : 'them')

/** « 16.24.1 » → « 16.24 » (the journal keeps major.minor), or null. */
export function patchOf(ddragonVersion: string): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})(?:\.|$)/.exec(ddragonVersion)
  return m ? `${m[1]}.${m[2]}` : null
}

/** A game is filed when its draft was played to the end and both camps have their lanes. */
export const isFilable = (g: GameRecord): boolean => g.lanes.A !== null && g.lanes.B !== null && g.actions.length === STEP_COUNT && g.actions.every((a) => a !== null)

/** The notes the journal keeps: what the lanes went through and what the draft went through (5.8, 6.7). */
export function notesOf(g: GameRecord): string | null {
  const parts: string[] = []
  const camps: [Team, string][] = [['A', 'nous'], ['B', 'adverse']]
  const unvalidated = camps.filter(([t]) => g.lanesUnvalidated[t]).map(([, n]) => n)
  if (unvalidated.length) parts.push(`lanes non validées (${unvalidated.join(', ')})`)
  if (g.fixedByA.B) parts.push('lanes adverses corrigées par A')
  const undos = g.events.filter((e) => e.type === 'undo')
  if (undos.length) parts.push(`annulations : ${undos.map((e) => `${e.team === 'A' ? 'nous' : 'adverse'}${e.champion ? ` ${e.champion}` : ''} (étape ${e.afterStep + 1})`).join(', ')}`)
  const pens = g.events.filter((e) => e.type === 'penalty')
  if (pens.length) parts.push(`pénalités : ${pens.map((e) => `${e.team === 'A' ? 'nous' : 'adverse'} (étape ${e.afterStep + 1})`).join(', ')}`)
  return parts.length ? `Drafter G${g.n} · ${parts.join(' · ')}` : null
}

export function buildRecord(s: SeriesState): RecordPayload {
  const patch = patchOf(s.options.ddragonVersion)
  const games: RecordGame[] = []
  for (const g of s.games) {
    if (!isFilable(g)) continue
    const lanes = { A: [...g.lanes.A!], B: [...g.lanes.B!] }
    // the lanes the camps validated or the holder corrected are the roles of the journal, and they are always a
    // permutation of the picks (the machine checks it on every change)
    const actions: RecordAction[] = g.actions.map((a, i) => {
      const slot = SEQUENCE[i]
      const team: Team = g.sideA === slot.side ? 'A' : 'B'
      const e: RecordAction = { step: i, kind: slot.type, team: us(team), side: slot.side, champion: a!.champion, auto: a!.kind !== 'lock' }
      if (slot.type === 'pick' && a!.champion) {
        const lane = LANES[lanes[team].indexOf(a!.champion)]
        if (lane) e.lane = lane
      }
      return e
    })
    const events: RecordEvent[] = g.events.slice(0, 30).map((e) => ({
      after_step: e.afterStep,
      type: e.type,
      team: us(e.team),
      ...(e.type === 'undo' && e.champion ? { champion: e.champion } : {}),
    }))
    games.push({
      n: g.n,
      sideA: g.sideA,
      winner: g.winner,
      matchId: g.matchId,
      endedAt: g.endedAt !== null ? new Date(g.endedAt).toISOString() : s.endedAt !== null ? new Date(s.endedAt).toISOString() : null,
      patch,
      lanes,
      actions: { actions, events },
      notes: notesOf(g),
    })
  }
  return { seriesId: s.id, games }
}
