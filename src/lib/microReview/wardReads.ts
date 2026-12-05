/**
 * Wards read for the session sheet (02/12, DECISIONS; docs/moteur/RAPPORT_02-12_wards_crossmap.md). FIGURES ONLY: no
 * mistake, no tag.
 *
 * Riot gives NO position for a ward (WARD_PLACED carries the placer, the time and the type only). The ward is placed at
 * most ~600 units from its placer (trinket and ward cast range), so its place is ESTIMATED as the placer's position at
 * that time, with its confidence radius (positionTrack.ts, 02/12: between the anchors of the timeline). A ward is read at
 * spot level only when that radius is ≤ 1 470 (a spot of the user's map), at zone level when ≤ 3 700, and is otherwise
 * « uncertain »: no zone, side, stance, setup or bad ward is claimed for it. Atakhan no longer exists in 2026 (patch 26.1).
 *
 * Per ward:
 *  - zone: on one of the usable ward spots of the Dragon or of the Baron side (Baron, Herald, Grubs) drawn on the user's
 *    map (wardSpots.ts: the pit and its bushes, the jungle entrances): within `spotRadius` of a spot (a ward's vision +
 *    its cast range), or elsewhere; `spot` says which kind;
 *  - territory: own jungle, enemy jungle, river, lane (geometry.ts);
 *  - deep: placed in a jungle, offensive in the enemy one, defensive in one's own (any ward type, both teams);
 *  - stance: offensive on the enemy half, defensive on one's own half; in the river, offensive when the placer's team is
 *    ahead (gold first: ≥ `ahead.gold`; or ≥ `ahead.goldWithKills` with ≥ `ahead.kills` more kills), defensive when
 *    behind (same thresholds), else neutral. A high KDA with even gold is not « ahead »;
 *  - setup: in an objective's perimeter, placed in the `setupSec` before that objective was taken (it was played);
 *  - bad: placed on the opposite side (top / bot half of the map) of the play that follows within `playWithinSec` (an
 *    objective taken, a tower falling, a fight of ≥ `fightKills` kills), unless the placer stays on the ward's side
 *    during that play. The user's « unless the whole enemy team is visible » cannot be read: Riot gives no fog data.
 */
import { BARON_PIT, DRAGON_PIT, dist, territoryOf, type Point, type TeamId } from './geometry'
import { buildLedgerTrack, killChains, type LedgerTrack } from './ledgerCore'
import { SPOT_VISION_RADIUS, WARD_SPOTS, type SpotKind, type WardSpot } from './wardSpots'
import { objectiveRules, type ObjectiveRulesBlock } from './objectiveRules'
import { precisionOf, type PositionPrecision } from './positionTrack'
import { teamCall } from './timelineState'

/** v4 (05/12, RAPPORT_REVUE_MOTEUR_05-12.md § 4): the territory, the stance and a bad ward are claimed only when the whole
 *  confidence disc of the placer agrees — at zone precision the territory was right 72 % of the time. */
export const WARD_READS_VERSION = 4

export const WARD_SPEC = {
  /** A ward counts on a spot within its vision (~910) + the cast range (~600) of the spot's centre (02/12, user map). */
  spotRadius: SPOT_VISION_RADIUS + 600,
  setupSec: 60,
  playWithinSec: 60,
  fightKills: 3,
  fightGapSec: 20,
  ahead: { gold: 1000, goldWithKills: 500, kills: 3 },
} as const

/** 'uncertain' (02/12): the placer's position is not precise enough to say (confidence radius > 3 700). */
export type WardZone = 'dragon' | 'baron' | 'other' | 'uncertain'
export type WardStance = 'offensive' | 'defensive' | 'neutral' | 'uncertain'
export type MapHalf = 'top' | 'bot'

export interface WardRead {
  tSec: number
  pid: number
  team: TeamId
  wardType: string
  /** Estimated place (the placer's position); null when the placer's position is unknown. */
  at: Point | null
  /** Confidence radius of the estimated place (units; null when unknown), and the level it can be read at. */
  radius: number | null
  precision: PositionPrecision
  /** Read at spot level (precision 'spot'). */
  precise: boolean
  zone: WardZone
  /** The kind of the nearest spot of its zone (02/12 map): the pit and its bushes, or a jungle entrance; null elsewhere. */
  spot: SpotKind | null
  territory: 'own' | 'enemy' | 'river' | null
  deep: 'offensive' | 'defensive' | null
  stance: WardStance
  /** The team's state when the ward is placed: gold gap (team, us − them) and kill gap. */
  goldGap: number
  killGap: number
  /** Objective it set up (placed in its perimeter in the minute before it was taken), else null. */
  setupFor: { kind: string; atSec: number; ours: boolean } | null
  /** Opposite to the play that followed (and the placer did not stay on the ward's side). */
  bad: { play: 'objective' | 'tower' | 'fight'; atSec: number } | null
}

/** Top half (Baron side) or bottom half (Dragon side) of the map: split by the mid diagonal. */
export const halfOf = (p: Point): MapHalf => (p.y - p.x >= 0 ? 'top' : 'bot')

interface Play { kind: 'objective' | 'tower' | 'fight'; atSec: number; at: Point }

function playsOf(tr: LedgerTrack, rules: ObjectiveRulesBlock | null, S: typeof WARD_SPEC): Play[] {
  const out: Play[] = []
  for (const o of rules?.objectives ?? []) out.push({ kind: 'objective', atSec: o.atSec, at: o.kind === 'dragon' || o.kind === 'elder' ? DRAGON_PIT : BARON_PIT })
  for (const e of tr.events) if (e.type === 'BUILDING_KILL' && e.buildingType === 'TOWER_BUILDING' && e.position) out.push({ kind: 'tower', atSec: e.timestamp / 1000, at: e.position })
  for (const ch of killChains(tr.kills, S.fightGapSec * 1000)) {
    const pos = ch.filter((k) => k.position).map((k) => k.position as Point)
    if (ch.length >= S.fightKills && pos.length) out.push({ kind: 'fight', atSec: ch[0].timestamp / 1000, at: { x: pos.reduce((s, p) => s + p.x, 0) / pos.length, y: pos.reduce((s, p) => s + p.y, 0) / pos.length } })
  }
  return out.sort((a, b) => a.atSec - b.atSec)
}

/** Every ward of the game (both teams), read. `rules`: blocks per team when already read. */
export function wardReads(match: any, timeline: any, opts: { track?: LedgerTrack | null; rules?: Partial<Record<TeamId, ObjectiveRulesBlock | null>>; spec?: typeof WARD_SPEC } = {}): WardRead[] | null {
  const tr = opts.track ?? buildLedgerTrack(match, timeline)
  if (!tr) return null
  const S = opts.spec ?? WARD_SPEC
  const rulesOf = (team: TeamId): ObjectiveRulesBlock | null => {
    if (opts.rules && team in opts.rules) return opts.rules[team] ?? null
    try { return objectiveRules(match, timeline, team, tr) } catch { return null }
  }
  const blocks: Record<TeamId, ObjectiveRulesBlock | null> = { 100: rulesOf(100), 200: rulesOf(200) }
  // Objectives and plays are the same for both teams; read from the blue block (its entries carry both teams' takes).
  const objectives = blocks[100]?.objectives ?? blocks[200]?.objectives ?? []
  const plays = playsOf(tr, blocks[100] ?? blocks[200], S)
  const out: WardRead[] = []
  for (const e of tr.events) {
    if (e.type !== 'WARD_PLACED' || !(e.creatorId > 0) || e.wardType === 'UNDEFINED') continue
    const team = tr.teamOf(e.creatorId) as TeamId | undefined
    if (team !== 100 && team !== 200) continue
    const tSec = e.timestamp / 1000
    const est = tr.posInfoAt(e.creatorId, e.timestamp)
    const precision: PositionPrecision = est ? precisionOf(est.radius) : 'uncertain'
    // Uncertain: nothing is claimed from the place (no zone, side, stance, setup or bad ward).
    const at = est && precision !== 'uncertain' ? est.pos : null
    const near = at ? nearestSpot(at) : null
    const onSpot = near && near.d <= S.spotRadius ? near.spot : null
    const zone: WardZone = !at ? 'uncertain' : onSpot ? onSpot.objective : 'other'
    // The value of `f` when the centre and 8 points of the confidence circle all give it; null when they disagree.
    const settled = <T,>(f: (p: Point) => T): T | null => {
      if (!at || !est) return null
      const v = f(at)
      for (let j = 0; j < 8 && est.radius > 0; j++) {
        const a = (j * Math.PI) / 4
        if (f({ x: at.x + est.radius * Math.cos(a), y: at.y + est.radius * Math.sin(a) }) !== v) return null
      }
      return v
    }
    const terr = settled((p) => territoryOf(p, team))
    const territory = terr
    const inJungle = !!at && (terr === 'own' || terr === 'enemy') && !isLane(at)
    const deep = inJungle ? (terr === 'enemy' ? 'offensive' : 'defensive') : null
    // 02/12: the gap at the ward's time (not the minute before), with its margin.
    const { gap: goldGap, margin } = tr.state.teamGapAt(team, e.timestamp)
    const killGap = tr.kills.filter((k) => k.timestamp <= e.timestamp).reduce((s, k) => s + (tr.teamOf(k.killerId) === team ? 1 : tr.teamOf(k.victimId) === team ? -1 : 0), 0)
    // Gold first: the gold call alone, or the lower bar when the kills agree. Inside the margin: uncertain.
    const call = teamCall(goldGap, margin, S.ahead.gold)
    const withKills = killGap >= S.ahead.kills ? teamCall(goldGap, margin, S.ahead.goldWithKills) : killGap <= -S.ahead.kills ? teamCall(goldGap, margin, S.ahead.goldWithKills) : null
    const river: WardStance = call === 'ahead' || (withKills === 'ahead' && killGap > 0) ? 'offensive'
      : call === 'behind' || (withKills === 'behind' && killGap < 0) ? 'defensive'
        : call === 'uncertain' || withKills === 'uncertain' ? 'uncertain' : 'neutral'
    const stance: WardStance = !at || !terr ? 'uncertain' : terr === 'enemy' ? 'offensive' : terr === 'own' ? 'defensive' : river
    const setupObj = zone === 'other' || zone === 'uncertain' ? null : objectives.find((o) => o.atSec >= tSec && o.atSec <= tSec + S.setupSec && (zone === 'dragon') === (o.kind === 'dragon' || o.kind === 'elder'))
    const play = at ? plays.find((p) => p.atSec >= tSec && p.atSec <= tSec + S.playWithinSec) : undefined
    let bad: WardRead['bad'] = null
    // A ward « opposite to the play » only when the whole disc is on the other half.
    const half = settled(halfOf)
    if (play && at && half && halfOf(play.at) !== half) {
      // The placer during the play: read at zone level only; uncertain, the ward is not called bad.
      const t = tr.posInfoAt(e.creatorId, play.atSec * 1000)
      const there = t && (t.kind === 'dead' || precisionOf(t.radius) !== 'uncertain') ? t.pos : null
      if (there && halfOf(there) !== halfOf(at)) bad = { play: play.kind, atSec: Math.round(play.atSec) }
    }
    out.push({
      tSec: Math.round(tSec), pid: e.creatorId, team, wardType: String(e.wardType), at: at ? { x: Math.round(at.x), y: Math.round(at.y) } : null,
      radius: est ? est.radius : null, precision, precise: precision === 'spot',
      zone, spot: onSpot && precision === 'spot' ? onSpot.kind : null, territory, deep, stance, goldGap, killGap,
      setupFor: setupObj ? { kind: setupObj.kind, atSec: Math.round(setupObj.atSec), ours: team === 100 ? setupObj.ours : !setupObj.ours } : null,
      bad,
    })
  }
  return out
}

/** The nearest usable ward spot of the user's map. */
function nearestSpot(p: Point): { spot: WardSpot; d: number } {
  let best = { spot: WARD_SPOTS[0], d: Infinity }
  for (const s of WARD_SPOTS) { const d = dist(p, s.at); if (d < best.d) best = { spot: s, d } }
  return best
}

/** A lane strip (not jungle): near the map edges or the mid diagonal. */
function isLane(p: Point): boolean {
  const edge = p.x < 2000 || p.y < 2000 || p.x > 12800 || p.y > 12800
  const mid = Math.abs(p.y - p.x) < 1400
  return edge || mid
}

export interface WardFigures {
  wards: number
  /** Wards read at spot level (confidence radius ≤ 1 470). */
  precise: number
  /** 02/12: wards by the level their place can be read at (spot ≤ 1 470, zone ≤ 3 700, uncertain beyond). */
  byPrecision: Record<PositionPrecision, number>
  byZone: Record<WardZone, number>
  /** 02/12 map: wards on a pit / bush spot or on a jungle entrance of either objective. */
  bySpot: Record<SpotKind, number>
  stance: Record<WardStance, number>
  deep: { offensive: number; defensive: number }
  setup: number
  /** Objectives of the game that had at least one setup ward of the team, and those taken. */
  setupObjectives: { n: number; taken: number }
  bad: number
  /** A few bad wards with their play, for the sheet (« 12:40 : ward bot, puis Herald à 13:05 »). */
  badExamples: Array<{ tSec: number; play: 'objective' | 'tower' | 'fight'; playAtSec: number }>
}

/** The figures of one player (`pid`) or of a team (`team`, pid null). */
export function wardFigures(reads: WardRead[], who: { pid?: number | null; team?: TeamId | null }): WardFigures {
  const mine = reads.filter((r) => (who.pid != null ? r.pid === who.pid : r.team === who.team))
  const setupKeys = new Map<string, boolean>()
  for (const r of mine) if (r.setupFor) setupKeys.set(`${r.setupFor.kind}:${r.setupFor.atSec}`, r.setupFor.ours)
  const bad = mine.filter((r) => r.bad)
  return {
    wards: mine.length,
    precise: mine.filter((r) => r.precise).length,
    byPrecision: { spot: mine.filter((r) => r.precision === 'spot').length, zone: mine.filter((r) => r.precision === 'zone').length, uncertain: mine.filter((r) => r.precision === 'uncertain').length },
    bySpot: { pit: mine.filter((r) => r.spot === 'pit').length, entrance: mine.filter((r) => r.spot === 'entrance').length },
    byZone: { dragon: mine.filter((r) => r.zone === 'dragon').length, baron: mine.filter((r) => r.zone === 'baron').length, other: mine.filter((r) => r.zone === 'other').length, uncertain: mine.filter((r) => r.zone === 'uncertain').length },
    stance: { offensive: mine.filter((r) => r.stance === 'offensive').length, defensive: mine.filter((r) => r.stance === 'defensive').length, neutral: mine.filter((r) => r.stance === 'neutral').length, uncertain: mine.filter((r) => r.stance === 'uncertain').length },
    deep: { offensive: mine.filter((r) => r.deep === 'offensive').length, defensive: mine.filter((r) => r.deep === 'defensive').length },
    setup: mine.filter((r) => r.setupFor).length,
    setupObjectives: { n: setupKeys.size, taken: [...setupKeys.values()].filter(Boolean).length },
    bad: bad.length,
    badExamples: bad.slice(0, 3).map((r) => ({ tSec: r.tSec, play: r.bad!.play, playAtSec: r.bad!.atSec })),
  }
}

/** Sum of several games' (or players') figures; null when none has them. Examples: the first three. */
export function sumWardFigures(list: Array<WardFigures | null | undefined>): WardFigures | null {
  const rows = list.filter((x): x is WardFigures => !!x)
  if (!rows.length) return null
  const t: WardFigures = { wards: 0, precise: 0, byPrecision: { spot: 0, zone: 0, uncertain: 0 }, byZone: { dragon: 0, baron: 0, other: 0, uncertain: 0 }, bySpot: { pit: 0, entrance: 0 }, stance: { offensive: 0, defensive: 0, neutral: 0, uncertain: 0 }, deep: { offensive: 0, defensive: 0 }, setup: 0, setupObjectives: { n: 0, taken: 0 }, bad: 0, badExamples: [] }
  for (const r of rows) {
    t.wards += r.wards; t.precise += r.precise ?? 0; t.setup += r.setup; t.bad += r.bad
    for (const k of ['dragon', 'baron', 'other', 'uncertain'] as const) t.byZone[k] += r.byZone[k] ?? 0
    for (const k of ['spot', 'zone', 'uncertain'] as const) t.byPrecision[k] += r.byPrecision?.[k] ?? 0
    t.bySpot.pit += r.bySpot?.pit ?? 0; t.bySpot.entrance += r.bySpot?.entrance ?? 0
    for (const k of ['offensive', 'defensive', 'neutral', 'uncertain'] as const) t.stance[k] += r.stance[k] ?? 0
    t.deep.offensive += r.deep.offensive; t.deep.defensive += r.deep.defensive
    t.setupObjectives.n += r.setupObjectives.n; t.setupObjectives.taken += r.setupObjectives.taken
    for (const e of r.badExamples) if (t.badExamples.length < 3) t.badExamples.push(e)
  }
  return t
}
