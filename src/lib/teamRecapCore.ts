/**
 * Stats collectives v2 (10/12, DECISIONS 10/12 « Stats collectives refondues »). Pure, shared by the desktop and the web.
 *
 * Every team game (flex, scrim, tournament; before Ascend too: a Riot match + its timeline is enough) is reduced to a
 * compact record (`recordOfGame`), then the page's shared filters pick the games (`filterRecords`: « min du roster »,
 * « Joueurs », the role per player, « compter les sessions d'équipe non planifiées ») and the team figures are summed
 * here (`teamRecap`): winrate per side, objectives, early-game heatmap, gold curves, winrate when an objective is taken
 * or conceded, gold gained after a nash / an elder / a nash-vs-elder trade. A game without timeline keeps its
 * end-of-game figures (side, result, duration) and is left out of what needs the timeline, never counted as zero.
 */
import type { TeamGameTimeline, TeamTimelineEvent, ObjectiveKind } from './analyst'
import { normalizeRole } from './teamIdentity'

export type RecapSource = 'flex' | 'scrim' | 'tournament'
export type RecapSide = 'blue' | 'red'

/** One roster player of our side in a game: the table's row id and the role he played there. */
export interface RecordPlayer { memberId: string; role: string }

export interface TeamGameRecord {
  /** Riot match id (or the imported game's key). */
  key: string
  matchId: string | null
  source: RecapSource
  playedAt: number | null
  durationSec: number
  side: RecapSide
  win: boolean
  /** The team session it belongs to (Ascend), null for a game outside any session. */
  sessionId: string | null
  /** The session is an unplanned team session (team_sessions.unplanned). */
  unplanned: boolean
  roster: RecordPlayer[]
  /** The timeline was read: events, gold and positions below are known. */
  hasTimeline: boolean
  events: TeamTimelineEvent[]
  /** Our total gold minus theirs per minute frame, the whole game (the last frame is the game's end). */
  goldDiff: number[]
  /** Our total gold per minute frame, the whole game (the curves read 0..CURVE_MINUTES). */
  teamGold: number[]
  /**
   * 10/12 heatmaps, sparse ([cell, weight] pairs on a HEAT × HEAT grid, row-major, y from the bottom, seen from our
   * base): our players' positions EARLY_FROM–EARLY_TO min; the fights after EARLY_TO (kill positions weighted by the
   * players in them); our ward placements before and after EARLY_TO (the placer's position at that second, interpolated
   * from the minute frames: match-v5 gives no ward position). A kind without data is absent.
   */
  heat?: Partial<Record<HeatSource, SparseGrid>>
  opponentName: string | null
}

/** [cell index, weight] pairs. */
export type SparseGrid = Array<[number, number]>
export type HeatSource = 'activity' | 'fights' | 'visionEarly' | 'visionLate'
/** The carousel's maps: the 4 sources and the whole game's vision (early + late). */
export type HeatKind = HeatSource | 'visionAll'
export const HEAT_KINDS: readonly HeatKind[] = ['activity', 'fights', 'visionEarly', 'visionLate', 'visionAll']

export const CURVE_MINUTES = 30
/** The heatmap's grid (the map is 0..15 000 units on both axes): 24 cells of 625 units, fine enough for the zones. */
export const HEAT = 24
export const MAP_SIZE = 15_000
/** Early game: minutes 1 to 14 (the plates fall at 14:00). */
export const EARLY_FROM = 1
export const EARLY_TO = 14
/** The window after a nash / an elder: 3 minutes (nash buff 180 s; the elder's 150 s rounded to the minute frames). */
export const AFTER_MIN = 3
/** A nash and an elder taken by opposite teams within this many seconds are a trade. */
export const TRADE_SEC = 120

// ── Records ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** The cell of a map position, seen from our base (red side turned around: our base is always bottom left). */
export function cellOf(rx: number, ry: number, ourTeamId: 100 | 200): number {
  const x = ourTeamId === 200 ? MAP_SIZE - rx : rx
  const y = ourTeamId === 200 ? MAP_SIZE - ry : ry
  const cx = Math.min(HEAT - 1, Math.max(0, Math.floor((x / MAP_SIZE) * HEAT)))
  const cy = Math.min(HEAT - 1, Math.max(0, Math.floor((y / MAP_SIZE) * HEAT)))
  return cy * HEAT + cx
}

function sparse(acc: Map<number, number>): SparseGrid | undefined {
  return acc.size ? [...acc.entries()].sort((a, b) => a[0] - b[0]) : undefined
}

/** Where a player stood at `sec`, interpolated between the minute frames (null without both frames). */
function positionAt(p: { x?: number[]; y?: number[] }, sec: number): [number, number] | null {
  const m = Math.floor(sec / 60)
  const f = sec / 60 - m
  const x0 = p.x?.[m], y0 = p.y?.[m]
  if (typeof x0 !== 'number' || typeof y0 !== 'number') return null
  const x1 = p.x?.[m + 1], y1 = p.y?.[m + 1]
  if (typeof x1 !== 'number' || typeof y1 !== 'number') return [x0, y0]
  return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f]
}

/** The game's heat grids (sparse), from its timeline summary; absent kinds have no data. */
export function heatsOf(summary: TeamGameTimeline | null, ourTeamId: 100 | 200): TeamGameRecord['heat'] {
  const block = summary?.players
  if (!block) return undefined
  const ours = block.players.filter((p) => p.teamId === ourTeamId)
  const oursIds = new Set(ours.map((p) => p.pid))
  const isOurs = (pid: number) => oursIds.has(pid) || (!oursIds.size && (ourTeamId === 100 ? pid >= 1 && pid <= 5 : pid >= 6 && pid <= 10))
  const add = (acc: Map<number, number>, cell: number, w = 1) => acc.set(cell, (acc.get(cell) ?? 0) + w)
  const activity = new Map<number, number>(), fights = new Map<number, number>(), vEarly = new Map<number, number>(), vLate = new Map<number, number>()
  for (const p of ours) {
    for (let m = EARLY_FROM; m <= EARLY_TO; m++) {
      const x = p.x?.[m], y = p.y?.[m]
      if (typeof x === 'number' && typeof y === 'number') add(activity, cellOf(x, y, ourTeamId))
    }
  }
  // Fights after the early game: every kill our team is in (killer, victim or assist), weighted by the players in it.
  for (const k of block.kills ?? []) {
    if (k.t < EARLY_TO * 60_000 || k.x == null || k.y == null) continue
    if (!(isOurs(k.killer) || isOurs(k.victim) || k.assists.some(isOurs))) continue
    add(fights, cellOf(k.x, k.y, ourTeamId), 1 + k.assists.length)
  }
  // Our ward placements: the placer's position at that second (match-v5 has no ward position).
  const byPid = new Map(ours.map((p) => [p.pid, p]))
  for (const w of block.wards ?? []) {
    if (w.kind !== 'place') continue
    const p = byPid.get(w.pid)
    const at = p ? positionAt(p, w.t / 1000) : null
    if (!at) continue
    add(w.t < EARLY_TO * 60_000 ? vEarly : vLate, cellOf(at[0], at[1], ourTeamId))
  }
  const out: NonNullable<TeamGameRecord['heat']> = {}
  const a = sparse(activity), f = sparse(fights), e = sparse(vEarly), l = sparse(vLate)
  if (a) out.activity = a
  if (f) out.fights = f
  if (e) out.visionEarly = e
  if (l) out.visionLate = l
  return Object.keys(out).length ? out : undefined
}

/** A sparse grid as the dense HEAT × HEAT one (the old `early` shape, for the tests and the zones). */
export function denseOf(g: SparseGrid | undefined | null): number[] | null {
  if (!g?.length) return null
  const out = new Array(HEAT * HEAT).fill(0)
  for (const [i, v] of g) out[i] += v
  return out
}

/** Kept for the callers that read the early-game positions alone (dense grid). */
export function earlyHeat(summary: TeamGameTimeline | null, ourTeamId: 100 | 200): number[] | null {
  return denseOf(heatsOf(summary, ourTeamId)?.activity)
}

/**
 * Our side's total gold per minute frame, from the summary's per-player series. The whole game: v2.0 feedback (11/12)
 * the series stopped at minute 30, so no elder (all taken after 29:00 on the cached games) ever had a window.
 */
function teamGoldOf(summary: TeamGameTimeline | null, ourTeamId: 100 | 200): number[] {
  const players = summary?.players?.players?.filter((p) => p.teamId === ourTeamId && p.gold?.length) ?? []
  if (!players.length) return []
  const len = Math.max(...players.map((p) => p.gold.length))
  return Array.from({ length: len }, (_, m) => players.reduce((s, p) => s + (p.gold[m] ?? p.gold[p.gold.length - 1] ?? 0), 0))
}

export interface RecordInput {
  key: string
  matchId: string | null
  source: RecapSource
  playedAt: number | null
  sessionId: string | null
  unplanned: boolean
  /** Raw participants (Riot or imported), with teamId, win, teamPosition. */
  participants: any[]
  durationSec: number
  ourTeamId: 100 | 200
  summary: TeamGameTimeline | null
  /** The roster row a participant is, or null. */
  memberOf: (p: any) => string | null
}

export function recordOfGame(g: RecordInput): TeamGameRecord {
  const ours = g.participants.filter((p) => p.teamId === g.ourTeamId)
  const roster: RecordPlayer[] = []
  for (const p of ours) {
    const id = g.memberOf(p)
    if (id && !roster.some((r) => r.memberId === id)) roster.push({ memberId: id, role: normalizeRole(p.teamPosition || p.individualPosition) || '' })
  }
  const s = g.summary
  return {
    key: g.key, matchId: g.matchId, source: g.source, playedAt: g.playedAt,
    durationSec: s?.durationSec || g.durationSec,
    side: g.ourTeamId === 100 ? 'blue' : 'red',
    win: s ? s.win : ours.some((p) => p.win),
    sessionId: g.sessionId, unplanned: g.unplanned, roster,
    hasTimeline: !!s,
    events: s?.events ?? [],
    goldDiff: s?.goldDiffByMinute ?? [],
    teamGold: teamGoldOf(s, g.ourTeamId),
    heat: heatsOf(s, g.ourTeamId),
    opponentName: s?.opponentName ?? null,
  }
}

// ── Shared filters ───────────────────────────────────────────────────────────────────────────────────────────────

export interface RecapFilters {
  /** « min du roster »: counted roster players on our side for a flex game (an imported game needs one). */
  minTogether: number
  /** « Joueurs »: whether a roster row counts. */
  counted: (memberId: string) => boolean
  /** The role chosen per player (only for players seen at several roles); absent = every role. */
  roleOf: Readonly<Record<string, string | null | undefined>>
  /** « compter les sessions d'équipe non planifiées ». */
  unplanned: boolean
}

/** Whether a game's roster player counts under the filters (checked, and at the chosen role when one is chosen). */
export function playerCounts(r: RecordPlayer, f: Pick<RecapFilters, 'counted' | 'roleOf'>): boolean {
  if (!f.counted(r.memberId)) return false
  const role = f.roleOf[r.memberId]
  return !role || r.role === role
}

/**
 * 12/12 (bug « les flex du roster ne sont pas récupérées »): « min du roster » counts every checked roster player present,
 * whatever role he played. The role chosen for a player only narrows HIS rows (playerCounts, collectiveStats' player
 * rows): it never hides a game the others played together (decision of 10/12, « ne change rien pour les autres joueurs »).
 * Before, ExCiiD set to SUPPORT with min 4 hid every flex where he played top with Ayura, Njörd and Suoma.
 */
export function filterRecords<T extends Pick<TeamGameRecord, 'roster' | 'source' | 'unplanned'>>(games: readonly T[], f: RecapFilters): T[] {
  return games.filter((g) => {
    if (g.unplanned && !f.unplanned) return false
    const n = g.roster.filter((r) => f.counted(r.memberId)).length
    return n >= (g.source === 'flex' ? f.minTogether : 1)
  })
}

/** The roles each roster player played in these games, most played first (only what was detected in team games). */
export function rolesPlayed(games: readonly Pick<TeamGameRecord, 'roster'>[]): Record<string, Array<{ role: string; games: number }>> {
  const by = new Map<string, Map<string, number>>()
  for (const g of games) for (const r of g.roster) {
    if (!r.role) continue
    const m = by.get(r.memberId) ?? new Map<string, number>()
    m.set(r.role, (m.get(r.role) ?? 0) + 1)
    by.set(r.memberId, m)
  }
  const out: Record<string, Array<{ role: string; games: number }>> = {}
  for (const [id, m] of by) out[id] = [...m.entries()].map(([role, games]) => ({ role, games })).sort((a, b) => b.games - a.games)
  return out
}

// ── The recap ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface WinSplit { games: number; wins: number; winRate: number | null }
const split = (games: number, wins: number): WinSplit => ({ games, wins, winRate: games ? (wins / games) * 100 : null })
const avg = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

/** Winrate when we took the objective vs when the enemy did (a game where nobody took it is in neither). */
export interface TakenConceded { taken: WinSplit; conceded: WinSplit }

export type RecapObjective = 'dragon' | 'grubs' | 'herald' | 'baron' | 'elder' | 'tower'
export interface ObjectiveShare {
  kind: RecapObjective
  /** Taken per game (ours, theirs) over the games with a timeline. */
  oursPerGame: number
  theirsPerGame: number
  /** Our share of all the takes, null when nobody took it. */
  share: number | null
}

export interface GoldAfter {
  /** How many times it happened. */
  count: number
  /** Our team's gold gained in the AFTER_MIN minutes after it (mean), null when no window fit in the game. */
  gained: number | null
  /** The change of the gold gap (ours − theirs) over the same window (mean). */
  swing: number | null
  /** The games, for the frieze's link. */
  keys: string[]
}

export interface TeamRecap {
  games: number
  withTimeline: number
  result: WinSplit
  bySide: Record<RecapSide, WinSplit>
  bySource: Record<RecapSource, WinSplit>
  /** Game length buckets: < 25, 25–30, 30–35, ≥ 35 min. */
  byDuration: Array<{ from: number; to: number | null } & WinSplit>
  avgDurationSec: number | null
  objectives: ObjectiveShare[]
  /** The objective with our highest share (at least one take), null without timeline. */
  mostTaken: RecapObjective | null
  firstDragon: TakenConceded
  soul: TakenConceded
  herald: TakenConceded
  firstBlood: TakenConceded
  firstTower: TakenConceded
  /** Grubs: taken = at least 2 of 3, conceded = at most 1; byCount = winrate at 0, 1, 2 and 3 grubs taken. */
  grubs: TakenConceded & { byCount: WinSplit[] }
  /** Our mean total gold and the enemy's per minute (0..30). */
  goldCurve: { ours: Array<number | null>; theirs: Array<number | null> }
  /** « Écart de gold »: the mean gap per minute, all games, blue side, red side, wins, losses. */
  goldGap: { all: Array<number | null>; blue: Array<number | null>; red: Array<number | null>; wins: Array<number | null>; losses: Array<number | null> }
  /** Our positions 1–14 min over the games, normalised 0..1 (the busiest cell = 1); null without positions. */
  heat: HeatMap | null
  /** 10/12: every map of the carousel (activity, fights, vision early / late / whole game); null without data. */
  heats: Record<HeatKind, HeatMap | null>
  /** 10/12: the same per side (« Les deux », « Bleu », « Rouge »), with each side's games. */
  heatsBySide: ReturnType<typeof heatSetsBySide>
  afterBaron: GoldAfter
  afterElder: GoldAfter
  /** We took the nash while they took the elder (within TRADE_SEC). */
  tradeBaronForElder: GoldAfter
  /** We took the elder while they took the nash. */
  tradeElderForBaron: GoldAfter
}

const DURATIONS: Array<{ from: number; to: number | null }> = [{ from: 0, to: 25 }, { from: 25, to: 30 }, { from: 30, to: 35 }, { from: 35, to: null }]

function takenConceded(games: readonly TeamGameRecord[], pick: (g: TeamGameRecord) => boolean | null): TakenConceded {
  let tg = 0, tw = 0, cg = 0, cw = 0
  for (const g of games) {
    const v = pick(g)
    if (v === true) { tg++; if (g.win) tw++ } else if (v === false) { cg++; if (g.win) cw++ }
  }
  return { taken: split(tg, tw), conceded: split(cg, cw) }
}

const firstOfKind = (g: TeamGameRecord, kind: ObjectiveKind) => g.events.find((e) => e.kind === kind)
const countOf = (e: TeamTimelineEvent) => (e.kind === 'grubs' ? e.count ?? 1 : 1)

export function grubsTaken(g: TeamGameRecord): { ours: number; theirs: number } {
  let ours = 0, theirs = 0
  for (const e of g.events) if (e.kind === 'grubs') { if (e.ours) ours += countOf(e); else theirs += countOf(e) }
  return { ours, theirs }
}

/** A window shorter than this (the game ended right after the take) says nothing: no gold for it. */
export const MIN_WINDOW_SEC = 60

/**
 * A per-frame series at `sec`, linearly between the frames. Frame i is at i × 60 s, except the last one, which is the
 * game's end (match-v5: a 39:10 game has frames 0..39 at whole minutes, then one at 39:10). Null outside the series.
 */
export function seriesAt(series: readonly number[], sec: number, durationSec: number): number | null {
  if (!series.length || sec < 0) return null
  const last = series.length - 1
  const timeOf = (i: number) => (i === last && durationSec > 0 ? Math.max((last - 1) * 60, Math.min(i * 60, durationSec)) : i * 60)
  if (sec > timeOf(last)) return null
  const i = Math.min(last, Math.floor(sec / 60))
  if (i === last) return series[last]
  const t0 = timeOf(i), t1 = timeOf(i + 1)
  const f = t1 > t0 ? Math.min(1, (sec - t0) / (t1 - t0)) : 0
  return series[i] + (series[i + 1] - series[i]) * f
}

/**
 * Our gold gained and the gap's change in the AFTER_MIN minutes from the take (`atSec`), read at that second, not at
 * the minute before it. v2.0 feedback (11/12): a take whose game ends sooner (an elder usually ends it) reads until the
 * game's end, scaled to AFTER_MIN minutes so short and full windows average together; under MIN_WINDOW_SEC: null.
 */
export function goldWindow(g: Pick<TeamGameRecord, 'teamGold' | 'goldDiff' | 'durationSec'>, atSec: number): { gained: number | null; swing: number | null } {
  const span = AFTER_MIN * 60
  const read = (series: readonly number[]) => {
    const endOfSeries = series.length ? (g.durationSec > 0 ? Math.min(g.durationSec, (series.length - 1) * 60) : (series.length - 1) * 60) : 0
    const end = Math.min(atSec + span, endOfSeries)
    if (end - atSec < MIN_WINDOW_SEC) return null
    const a = seriesAt(series, atSec, g.durationSec), b = seriesAt(series, end, g.durationSec)
    return a == null || b == null ? null : Math.round(((b - a) * span) / (end - atSec))
  }
  return { gained: read(g.teamGold), swing: read(g.goldDiff) }
}

function goldAfter(items: Array<{ g: TeamGameRecord; atSec: number }>): GoldAfter {
  const gained: number[] = []
  const swing: number[] = []
  for (const { g, atSec } of items) {
    const w = goldWindow(g, atSec)
    if (w.gained != null) gained.push(w.gained)
    if (w.swing != null) swing.push(w.swing)
  }
  return { count: items.length, gained: avg(gained), swing: avg(swing), keys: [...new Set(items.map((i) => i.g.key))] }
}

/** Nash ↔ elder trades of a game: `mine` taken by us and `theirs` by them within TRADE_SEC; the window starts at the later one. */
export function trades(g: TeamGameRecord, mine: 'baron' | 'elder', theirs: 'baron' | 'elder'): number[] {
  const out: number[] = []
  const used = new Set<TeamTimelineEvent>()
  for (const a of g.events) {
    if (a.kind !== mine || !a.ours) continue
    const b = g.events.find((e) => e.kind === theirs && !e.ours && !used.has(e) && Math.abs(e.atSec - a.atSec) <= TRADE_SEC)
    if (!b) continue
    used.add(b)
    out.push(Math.max(a.atSec, b.atSec))
  }
  return out
}

/** A summed map: `grid` scaled on the busiest cell (0..1), `raw` the sums (for the zone shares), the games it read. */
export interface HeatMap { grid: number[]; raw: number[]; games: number }

/** 10/12 side toggle: « Les deux » (every game, seen from our base), or only the games played on one side. */
export type HeatSide = 'both' | 'blue' | 'red'
export const HEAT_SIDES: readonly HeatSide[] = ['both', 'blue', 'red']
export type HeatSet = Record<HeatKind, HeatMap | null>

/** Every map of the carousel for these games. */
export function heatSetOf(games: readonly Pick<TeamGameRecord, 'heat'>[]): HeatSet {
  return Object.fromEntries(HEAT_KINDS.map((k) => [k, heatMapOf(games, k)])) as HeatSet
}

/** The maps for both sides together and for each side alone, with the games each side has (timeline read). */
export function heatSetsBySide(games: readonly Pick<TeamGameRecord, 'heat' | 'side'>[]): Record<HeatSide, HeatSet> & { games: Record<HeatSide, number> } {
  const blue = games.filter((g) => g.side === 'blue'), red = games.filter((g) => g.side === 'red')
  return { both: heatSetOf(games), blue: heatSetOf(blue), red: heatSetOf(red), games: { both: games.length, blue: blue.length, red: red.length } }
}

/**
 * A grid in the Rift's true orientation (blue base bottom left). The grids are stored seen from our base, so a red
 * side game is turned around; turning it back is the cell order reversed (both axes flipped). The zone shares are read
 * on the stored grid (our jungle stays ours), only the drawing turns.
 */
export function trueOrientation(grid: readonly number[], side: 'blue' | 'red'): number[] {
  return side === 'red' ? [...grid].reverse() : [...grid]
}

/** The games' grids of one kind, summed then scaled on the busiest cell; null when no game has that kind. */
export function heatMapOf(games: readonly Pick<TeamGameRecord, 'heat'>[], kind: HeatKind): HeatMap | null {
  const sources: HeatSource[] = kind === 'visionAll' ? ['visionEarly', 'visionLate'] : [kind]
  const raw = new Array(HEAT * HEAT).fill(0)
  let n = 0
  for (const g of games) {
    let any = false
    for (const s of sources) for (const [i, v] of g.heat?.[s] ?? []) { raw[i] += v; any = true }
    if (any) n++
  }
  if (!n) return null
  const max = Math.max(...raw)
  return { grid: raw.map((v) => (max > 0 ? v / max : 0)), raw, games: n }
}

const meanCurve = (rows: number[][]) =>
  Array.from({ length: CURVE_MINUTES + 1 }, (_, m) => avg(rows.filter((r) => r.length > m).map((r) => r[m])))

export function teamRecap(games: readonly TeamGameRecord[]): TeamRecap {
  const tl = games.filter((g) => g.hasTimeline)
  const wins = games.filter((g) => g.win).length
  const sideSplit = (s: RecapSide) => { const x = games.filter((g) => g.side === s); return split(x.length, x.filter((g) => g.win).length) }
  const srcSplit = (s: RecapSource) => { const x = games.filter((g) => g.source === s); return split(x.length, x.filter((g) => g.win).length) }

  const KINDS: RecapObjective[] = ['dragon', 'grubs', 'herald', 'baron', 'elder', 'tower']
  const objectives: ObjectiveShare[] = KINDS.map((kind) => {
    let ours = 0, theirs = 0
    for (const g of tl) for (const e of g.events) if (e.kind === kind) { if (e.ours) ours += countOf(e); else theirs += countOf(e) }
    return { kind, oursPerGame: tl.length ? ours / tl.length : 0, theirsPerGame: tl.length ? theirs / tl.length : 0, share: ours + theirs ? ours / (ours + theirs) : null }
  })
  const ranked = objectives.filter((o) => o.share != null && o.oursPerGame > 0).sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || b.oursPerGame - a.oursPerGame)

  const grubs = takenConceded(tl, (g) => { const { ours, theirs } = grubsTaken(g); return ours + theirs === 0 ? null : ours >= 2 })
  const byCount = [0, 1, 2, 3].map((n) => { const x = tl.filter((g) => Math.min(3, grubsTaken(g).ours) === n); return split(x.length, x.filter((g) => g.win).length) })

  const heatsBySide = heatSetsBySide(tl)
  const heats = heatsBySide.both
  const heat = heats.activity

  const withGold = tl.filter((g) => g.teamGold.length)
  const on = (kind: 'baron' | 'elder') => tl.flatMap((g) => g.events.filter((e) => e.kind === kind && e.ours).map((e) => ({ g, atSec: e.atSec })))

  return {
    games: games.length,
    withTimeline: tl.length,
    result: split(games.length, wins),
    bySide: { blue: sideSplit('blue'), red: sideSplit('red') },
    bySource: { flex: srcSplit('flex'), scrim: srcSplit('scrim'), tournament: srcSplit('tournament') },
    byDuration: DURATIONS.map((d) => {
      const x = games.filter((g) => g.durationSec / 60 >= d.from && (d.to == null || g.durationSec / 60 < d.to))
      return { ...d, ...split(x.length, x.filter((g) => g.win).length) }
    }),
    avgDurationSec: avg(games.filter((g) => g.durationSec > 0).map((g) => g.durationSec)),
    objectives,
    mostTaken: ranked[0]?.kind ?? null,
    firstDragon: takenConceded(tl, (g) => firstOfKind(g, 'dragon')?.ours ?? null),
    soul: takenConceded(tl, (g) => {
      const d = g.events.filter((e) => e.kind === 'dragon')
      const ours = d.filter((e) => e.ours).length
      return ours >= 4 ? true : d.length - ours >= 4 ? false : null
    }),
    herald: takenConceded(tl, (g) => firstOfKind(g, 'herald')?.ours ?? null),
    firstBlood: takenConceded(tl, (g) => firstOfKind(g, 'firstBlood')?.ours ?? null),
    firstTower: takenConceded(tl, (g) => firstOfKind(g, 'tower')?.ours ?? null),
    grubs: { ...grubs, byCount },
    goldCurve: {
      ours: meanCurve(withGold.map((g) => g.teamGold)),
      theirs: meanCurve(withGold.filter((g) => g.goldDiff.length).map((g) => g.teamGold.slice(0, g.goldDiff.length).map((v, m) => v - g.goldDiff[m]))),
    },
    goldGap: {
      all: meanCurve(tl.map((g) => g.goldDiff)),
      blue: meanCurve(tl.filter((g) => g.side === 'blue').map((g) => g.goldDiff)),
      red: meanCurve(tl.filter((g) => g.side === 'red').map((g) => g.goldDiff)),
      wins: meanCurve(tl.filter((g) => g.win).map((g) => g.goldDiff)),
      losses: meanCurve(tl.filter((g) => !g.win).map((g) => g.goldDiff)),
    },
    heat,
    heats,
    heatsBySide,
    afterBaron: goldAfter(on('baron')),
    afterElder: goldAfter(on('elder')),
    tradeBaronForElder: goldAfter(tl.flatMap((g) => trades(g, 'baron', 'elder').map((atSec) => ({ g, atSec })))),
    tradeElderForBaron: goldAfter(tl.flatMap((g) => trades(g, 'elder', 'baron').map((atSec) => ({ g, atSec })))),
  }
}

/** A record in the shape the Objectives tab and the frieze read (TeamGameTimeline, without the per-player block). */
export function timelineOfRecord(r: TeamGameRecord): TeamGameTimeline {
  return {
    version: 1, gameId: r.key, matchId: r.matchId ?? r.key, playedAt: new Date(r.playedAt ?? 0).toISOString(), durationSec: r.durationSec,
    source: r.source, side: r.side, win: r.win, opponentName: r.opponentName, patch: '', grubsAvailable: 3, events: r.events, goldDiffByMinute: r.goldDiff,
  }
}

export type HeatZone = 'top' | 'mid' | 'bot' | 'ourJungle' | 'river' | 'theirJungle' | 'base'
export const HEAT_ZONES: readonly HeatZone[] = ['top', 'mid', 'bot', 'ourJungle', 'river', 'theirJungle']

/**
 * The zone of a map position seen from our base (bottom left), in map units. 10/12 fix: the zones used to be cut on
 * the 12-cell grid, two cells (2 500 units) per lane, so gromp, blue buff's side and the river mouths fell in the
 * lanes and the jungles read 0 %. Bands now follow the Rift: lanes 2 000 units from the edges, mid within 1 300 of its
 * diagonal, the river within 1 400 of the other one (pits included), the bases 3 000 from their corner.
 */
export function zoneOfPoint(x: number, y: number): HeatZone {
  if ((x < 3000 && y < 3000) || (x > MAP_SIZE - 3000 && y > MAP_SIZE - 3000)) return 'base'
  if (x < 2000 || y > MAP_SIZE - 2000) return 'top'
  if (y < 2000 || x > MAP_SIZE - 2000) return 'bot'
  if (Math.abs(x - y) < 1300) return 'mid'
  if (Math.abs(x + y - MAP_SIZE) < 1400) return 'river'
  return x + y < MAP_SIZE ? 'ourJungle' : 'theirJungle'
}

/** The zone of a heat cell: the zone of its centre. */
export function zoneOfCell(cx: number, cy: number): HeatZone {
  const size = MAP_SIZE / HEAT
  return zoneOfPoint((cx + 0.5) * size, (cy + 0.5) * size)
}

/** Our early-game time per zone (shares of the time outside the bases, 0..1); null without positions. */
export function heatZones(grid: readonly number[]): Record<Exclude<HeatZone, 'base'>, number> | null {
  const sum = { top: 0, mid: 0, bot: 0, ourJungle: 0, river: 0, theirJungle: 0 }
  let total = 0
  grid.forEach((v, i) => {
    const z = zoneOfCell(i % HEAT, Math.floor(i / HEAT))
    if (z === 'base' || !v) return
    sum[z] += v
    total += v
  })
  if (!total) return null
  for (const k of HEAT_ZONES) sum[k as Exclude<HeatZone, 'base'>] /= total
  return sum
}
