/**
 * 03/12/2026 (bug AscendTest: ExCiiD, top, counted support; Gridouu, support, counted top). A CUSTOM game has no role
 * select: the lane / role the League client (and a .rofl's TEAM_POSITION) gives is the client's own guess, often wrong
 * (EUW1_8062676277: Jax with TP and in top lane read « UTILITY », Nautilus with the support item read « TOP »). For a
 * custom game the position is deduced here, per team, from what the players did, in this order of trust:
 *   1. Smite                                   → jungle
 *   2. where they were, minutes 2 to 10        → the lane (timeline positions, when the timeline is there)
 *   3. the support item, the lowest lane CS    → support; the most jungle camps → jungle
 *   4. summoner spells (TP, heal, exhaust…)    → a lean only
 *   5. last resort: the roster role of a known member or guest
 *   6. a tie-break only: the client's own guess (its weight is below every other signal, so it never outvotes one)
 * Each signal scores every role; the team's players then get distinct roles with the best total (every assignment is
 * tried: 5! = 120). The signals that decided each player are kept for the diagnosis. Riot's own games (ranked, normal)
 * are never passed here: Riot fills teamPosition itself. Pure, no IO: shared by the LCU read, the .rofl / CSV imports
 * and the repair script.
 */

export const ROLES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
export type Role = typeof ROLES[number]
export type PositionSignal = 'smite' | 'lane' | 'supportItem' | 'lowCs' | 'jungleCamps' | 'spells' | 'roster' | 'client' | 'elimination'

/** What the rule reads of a participant (match-v5 field names). */
export interface PositionInput {
  participantId?: number
  teamId: number
  summoner1Id?: unknown
  summoner2Id?: unknown
  item0?: unknown; item1?: unknown; item2?: unknown; item3?: unknown; item4?: unknown; item5?: unknown; item6?: unknown
  totalMinionsKilled?: unknown
  neutralMinionsKilled?: unknown
  /** The client's / replay's own guess, a tie-break only. */
  teamPosition?: unknown
  individualPosition?: unknown
}

export interface PositionDecision { index: number; participantId: number | null; teamId: number; position: Role | ''; decidedBy: PositionSignal[] }

/** One frame a minute, the match-v5 timeline shape: participantFrames[participantId].position. */
export interface PositionFrame { participantFrames?: Record<string, { position?: { x?: unknown; y?: unknown } } | undefined> }

const SMITE = 11
/** Leans only: TP is taken top and mid, barrier mid and bot, ignite anywhere. */
const SPELL_LEANS: Record<number, Partial<Record<Role, number>>> = {
  12: { TOP: 25, MIDDLE: 20 }, // Teleport
  7: { BOTTOM: 40 }, // Heal
  3: { UTILITY: 40 }, // Exhaust
  14: { MIDDLE: 10, UTILITY: 10, TOP: 10 }, // Ignite
  21: { MIDDLE: 15, BOTTOM: 15 }, // Barrier
  1: { BOTTOM: 20 }, // Cleanse
  6: { TOP: 10, BOTTOM: 10 }, // Ghost
}
/** The support quest items (World Atlas and its upgrades; the older Spellthief / Relic / Steel / Spectral lines too). */
const SUPPORT_ITEMS = new Set([3865, 3866, 3867, 3869, 3870, 3871, 3876, 3877, 3850, 3851, 3853, 3854, 3855, 3857, 3858, 3859, 3860, 3862, 3863, 3864])

const W = { smite: 1000, lane: 400, supportItem: 300, lowCs: 150, jungleCamps: 150, roster: 20, client: 15 } as const

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** Summoner's Rift zone of a point (0-15 000 map units): a lane, the jungle (and river), or a base (ignored). */
export function zoneOf(x: number, y: number): 'TOP' | 'MIDDLE' | 'BOT' | 'JUNGLE' | 'BASE' {
  if (x + y < 3000 || x + y > 26000) return 'BASE'
  if ((x < 3500 && y > 5500) || (y > 11500 && x < 9500)) return 'TOP'
  if ((y < 3500 && x > 5500) || (x > 11500 && y < 9500)) return 'BOT'
  if (Math.abs(x - y) < 2200) return 'MIDDLE'
  return 'JUNGLE'
}

/** Where a participant spent minutes 2 to 10 (bases left out): the share of frames per zone, null without frames. */
export function lanePresence(frames: readonly PositionFrame[] | null | undefined, participantId: number | null): Record<'TOP' | 'MIDDLE' | 'BOT' | 'JUNGLE', number> | null {
  if (!frames || participantId == null) return null
  const count = { TOP: 0, MIDDLE: 0, BOT: 0, JUNGLE: 0 }
  let total = 0
  for (let minute = 2; minute <= 10 && minute < frames.length; minute++) {
    const pos = frames[minute]?.participantFrames?.[String(participantId)]?.position
    const x = n(pos?.x), y = n(pos?.y)
    if (!x && !y) continue
    const z = zoneOf(x, y)
    if (z === 'BASE') continue
    count[z]++
    total++
  }
  if (total === 0) return null
  return { TOP: count.TOP / total, MIDDLE: count.MIDDLE / total, BOT: count.BOT / total, JUNGLE: count.JUNGLE / total }
}

type Scores = Record<Role, Array<{ signal: PositionSignal; points: number }>>

function scoresOf(p: PositionInput, side: readonly PositionInput[], frames: readonly PositionFrame[] | null | undefined, rosterRole: Role | null): Scores {
  const s: Scores = { TOP: [], JUNGLE: [], MIDDLE: [], BOTTOM: [], UTILITY: [] }
  const add = (role: Role, signal: PositionSignal, points: number) => { if (points > 0) s[role].push({ signal, points }) }
  const spells = [n(p.summoner1Id), n(p.summoner2Id)]
  // 1. Smite
  if (spells.includes(SMITE)) add('JUNGLE', 'smite', W.smite)
  // 2. Lane presence, minutes 2-10
  const lane = lanePresence(frames, p.participantId ?? null)
  if (lane) {
    add('TOP', 'lane', W.lane * lane.TOP)
    add('MIDDLE', 'lane', W.lane * lane.MIDDLE)
    add('BOTTOM', 'lane', W.lane * lane.BOT)
    add('UTILITY', 'lane', W.lane * lane.BOT)
    add('JUNGLE', 'lane', W.lane * lane.JUNGLE)
  }
  // 3. Support item, lowest lane CS (the smiter left out), most jungle camps
  const items = [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6].map(n)
  if (items.some((i) => SUPPORT_ITEMS.has(i))) add('UTILITY', 'supportItem', W.supportItem)
  const laners = side.filter((q) => ![n(q.summoner1Id), n(q.summoner2Id)].includes(SMITE))
  if (laners.length >= 2 && laners.includes(p)) {
    const lowest = Math.min(...laners.map((q) => n(q.totalMinionsKilled)))
    if (n(p.totalMinionsKilled) === lowest && laners.filter((q) => n(q.totalMinionsKilled) === lowest).length === 1) add('UTILITY', 'lowCs', W.lowCs)
  }
  const camps = Math.max(...side.map((q) => n(q.neutralMinionsKilled)))
  if (camps >= 30 && n(p.neutralMinionsKilled) === camps && side.filter((q) => n(q.neutralMinionsKilled) === camps).length === 1) add('JUNGLE', 'jungleCamps', W.jungleCamps)
  // 4. Summoner spells
  for (const id of spells) for (const [role, points] of Object.entries(SPELL_LEANS[id] ?? {})) add(role as Role, 'spells', points as number)
  // 5. Roster role of a known member or guest
  if (rosterRole) add(rosterRole, 'roster', W.roster)
  // 6. Tie-break: the client's guess
  const client = roleOf(typeof p.teamPosition === 'string' && p.teamPosition ? p.teamPosition : typeof p.individualPosition === 'string' ? p.individualPosition : null)
  if (client) add(client, 'client', W.client)
  return s
}

const total = (parts: Array<{ points: number }>) => parts.reduce((a, b) => a + b.points, 0)

/** The best distinct-role assignment of one team (players beyond 5 stay unplaced). Deterministic on ties. */
function assign(scores: Scores[]): Array<Role | ''> {
  let best: { sum: number; roles: Array<Role | ''> } = { sum: -1, roles: scores.map(() => '') }
  const roles: Array<Role | ''> = scores.map(() => '')
  const used = new Set<Role>()
  const walk = (i: number, sum: number) => {
    if (i === scores.length) { if (sum > best.sum) best = { sum, roles: [...roles] }; return }
    let placed = false
    for (const r of ROLES) {
      if (used.has(r)) continue
      placed = true
      used.add(r); roles[i] = r
      walk(i + 1, sum + total(scores[i][r]))
      used.delete(r); roles[i] = ''
    }
    if (!placed) walk(i + 1, sum) // more than 5 players on the side
  }
  walk(0, 0)
  return best.roles
}

/**
 * The positions of a custom game's participants (same order as given), each with the signals that decided it.
 * `frames`: the match-v5 timeline frames (null when there is none: .rofl, CSV, a client read without timeline).
 * `rosterRoleOf`: the roster role of a participant the app knows (TOP, JUNGLE, MID/MIDDLE, ADC/BOTTOM, SUPPORT/UTILITY).
 */
export function inferCustomPositions<P extends PositionInput>(
  participants: readonly P[], frames?: readonly PositionFrame[] | null, rosterRoleOf?: (p: P) => string | null | undefined,
): PositionDecision[] {
  const out: PositionDecision[] = participants.map((p, index) => ({ index, participantId: p.participantId ?? null, teamId: p.teamId, position: '', decidedBy: [] }))
  for (const team of [100, 200]) {
    const idx = participants.map((p, i) => (p.teamId === team ? i : -1)).filter((i) => i >= 0)
    if (idx.length === 0) continue
    const side = idx.map((i) => participants[i])
    const scores = side.map((p) => scoresOf(p, side, frames ?? null, roleOf(rosterRoleOf?.(p))))
    const roles = assign(scores)
    idx.forEach((i, k) => {
      const role = roles[k]
      out[i].position = role
      if (!role) return
      const parts = scores[k][role]
      const by = [...new Set([...parts].sort((a, b) => b.points - a.points).map((x) => x.signal))]
      out[i].decidedBy = by.length ? by : ['elimination']
    })
  }
  return out
}

/** A roster role (the app's TOP / JUNGLE / MID / ADC / SUPPORT, or match-v5's) → match-v5 teamPosition. */
export function roleOf(v: string | null | undefined): Role | null {
  const r = (v ?? '').toUpperCase()
  if (r === 'TOP') return 'TOP'
  if (r === 'JUNGLE' || r === 'JGL' || r === 'JG') return 'JUNGLE'
  if (r === 'MID' || r === 'MIDDLE') return 'MIDDLE'
  if (r === 'ADC' || r === 'BOTTOM' || r === 'BOT') return 'BOTTOM'
  if (r === 'SUPPORT' || r === 'UTILITY' || r === 'SUP') return 'UTILITY'
  return null
}

/**
 * Applies the deduced positions to a match-v5 body of a custom game: teamPosition, individualPosition and lane, plus
 * `metadata.positionInference` (participantId, position, decidedBy) for the diagnosis. Returns the decisions.
 */
export function applyCustomPositions(match: any, frames?: readonly PositionFrame[] | null, rosterRoleOf?: (p: any) => string | null | undefined): PositionDecision[] {
  const parts: any[] = match?.info?.participants ?? []
  const decisions = inferCustomPositions(parts, frames, rosterRoleOf)
  for (const d of decisions) {
    const p = parts[d.index]
    p.teamPosition = d.position
    p.individualPosition = d.position
    p.lane = d.position
  }
  if (match?.metadata) {
    match.metadata.positionInference = decisions.map((d) => ({ participantId: d.participantId, position: d.position, decidedBy: d.decidedBy }))
  }
  return decisions
}

/** A custom game (no role select): the client's / replay's positions are not trusted. */
export function isCustomGame(match: any): boolean {
  const info = match?.info
  return info?.gameType === 'CUSTOM_GAME' || (info?.queueId === 0 && (match?.metadata?.dataVersion === 'lcu' || match?.metadata?.source === 'rofl'))
}
