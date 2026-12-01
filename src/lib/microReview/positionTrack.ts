/**
 * Where a champion stands at any millisecond, and how sure we are (02/12, docs/moteur/RAPPORT_02-12_precision_positions.md).
 *
 * Riot gives a position per champion once a minute. Between two snapshots the old reading drew a straight line, wrong by
 * 3 700 units in the median halfway through the minute. Here every timeline event that proves a place is an ANCHOR:
 * - the snapshots (exact);
 * - a death: the victim at the kill spot (exact), the killer and each assister near it (measured radius);
 * - a multikill / first blood (`CHAMPION_SPECIAL_KILL`): the killer, nearly exact;
 * - an epic monster, a building, a plate: the killer and the assisters near it;
 * - a purchase, a sale or an undo while alive: the player is in the shop, by the fountain;
 * - a respawn: the fountain;
 * - 02/12: a reading of the minimap of the user's own recording, once per second (electron/main/minimap), when one was
 *   read for the game (`setMinimapPoints`), with a radius by its correlation score.
 * Each anchor has a radius (its own error, p90 measured on the cache). At `ms` the champion is in the disc of the
 * tightest anchor before it (radius + the distance walkable since) and in that of the tightest one after it. The estimate
 * sits between their centres, weighted by those radii; its confidence radius is the size of the two discs' overlap, never
 * smaller than what the cache measured for the same situation. A pair of discs that do not meet means a jump (recall,
 * teleport): the radius then covers both.
 *
 * Nothing is fetched: everything comes from the Match-V5 + Timeline-V5 pair already cached.
 */
import { FOUNTAIN, dist, type Point, type TeamId } from './geometry'

export type AnchorKind = 'frame' | 'death' | 'special' | 'killer' | 'assist' | 'monster' | 'monster-assist' | 'building' | 'building-assist' | 'plate' | 'shop' | 'respawn' | 'minimap'
export interface Anchor { ts: number; pos: Point; r: number; kind: AnchorKind }

export type EstimateKind = 'dead' | 'anchored' | 'between' | 'jump' | 'one-sided'
export interface PositionEstimate {
  pos: Point
  /** Confidence radius (units): the champion is within it of `pos` (9 times out of 10 or more on the cache). */
  radius: number
  /** Worst case (units): the champion cannot be farther, at top speed, unless it jumped (recall, teleport). */
  bound: number
  kind: EstimateKind
  /** Seconds to the nearest anchor used. */
  gapSec: number
  /** Distance between the two anchors used (0 when one-sided): how far the champion had to travel. */
  spread?: number
}

export const POSITION_SPEC = {
  version: 1,
  /** Anchor radius by kind = p90 distance to the snapshot position, events within 1.5 s of a snapshot (483 games 16.x). */
  anchorRadius: {
    frame: 0, death: 300, special: 320, killer: 1100, assist: 2000, monster: 600, 'monster-assist': 1700,
    building: 950, 'building-assist': 1250, plate: 950, shop: 1500, respawn: 600,
    // Minimap readings: the radius depends on the score (minimapRadius); this is the worst band.
    minimap: 2300,
  } as Record<AnchorKind, number>,
  /**
   * Minimap reading radius by correlation score (× 100): [minimum score, radius] = p90 distance to the exact kill /
   * multikill / epic monster positions, cleaned readings of 16 recordings (scripts/minimap-evaluate.ts, 02/12):
   * 85+ p90 ~500 (n 252), 70-84 p90 600-1 750 (n 100), under 70 p90 2 330 (n 19).
   */
  minimapRadius: [[85, 500], [70, 1000], [0, 2300]] as ReadonlyArray<readonly [number, number]>,
  /** Top movement speed used to grow a disc (units per second): boots, items and dashes included (calibrated). */
  speed: 480,
  /** Confidence radius = this share of the worst case: held 94.5 % on the holdout snapshots, 89-91 % among the
   *  estimates it puts under a spot (calibrate-position-precision.ts). */
  confidence: 0.6,
  /** Farther than this from the last known place, a purchase follows a recall (a jump), not a walk home. */
  walkToShopMax: 4000,
  /** A recall lands this long before the purchase that follows it at most (players buy on landing). */
  recallLandMs: 3000,
  /** Length of a recall channel: the champion stands still that long before it lands. */
  recallChannelMs: 8000,
  /** A purchase this close after a death's respawn may still be made dead: not an anchor. */
  shopAfterRespawnMs: 2000,
  /** Candidate anchors are looked for this far on each side. */
  searchMs: 90_000,
  /** Radius thresholds of the readings: spot (a ward spot of the map) and zone. */
  spotRadius: 1470,
  zoneRadius: 3700,
} as const

export type PositionPrecision = 'spot' | 'zone' | 'uncertain'
export const precisionOf = (radius: number, spec = POSITION_SPEC): PositionPrecision =>
  radius <= spec.spotRadius ? 'spot' : radius <= spec.zoneRadius ? 'zone' : 'uncertain'

interface Life { ts: number; pos: Point; respawn: number }

/** Every anchor of every participant, sorted by time. `exclude` drops some (the calibration holds snapshots out). */
export function buildAnchors(
  frames: any[], frameTs: (i: number) => number, events: any[], lives: Map<number, Life[]>, teamOf: (id: number) => number | undefined,
  opts: { exclude?: (id: number, a: Anchor) => boolean; spec?: typeof POSITION_SPEC; minimap?: MinimapPoints | null } = {},
): Map<number, Anchor[]> {
  const spec = opts.spec ?? POSITION_SPEC
  const R = spec.anchorRadius
  const out = new Map<number, Anchor[]>()
  const add = (id: unknown, ts: number, pos: Point | undefined | null, kind: AnchorKind) => {
    if (typeof id !== 'number' || id <= 0 || !pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return
    const a: Anchor = { ts, pos: { x: pos.x, y: pos.y }, r: R[kind], kind }
    if (opts.exclude?.(id, a)) return
    const list = out.get(id) ?? []
    list.push(a)
    out.set(id, list)
  }
  const deadAt = (id: number, ms: number, graceMs = 0) => !!lives.get(id)?.some((d) => d.ts <= ms && ms < d.respawn + graceMs)
  frames.forEach((f, i) => {
    for (const [k, pf] of Object.entries((f?.participantFrames ?? {}) as Record<string, any>)) {
      const id = Number(pf?.participantId ?? k)
      const ts = frameTs(i)
      // A snapshot taken while dead shows the body: it is not where the champion will walk from.
      if (deadAt(id, ts)) continue
      add(id, ts, pf?.position, 'frame')
    }
  })
  for (const e of events) {
    const ts = e.timestamp as number
    const pos = e.position as Point | undefined
    switch (e.type) {
      case 'CHAMPION_KILL':
        add(e.killerId, ts, pos, 'killer')
        for (const a of e.assistingParticipantIds ?? []) add(a, ts, pos, 'assist')
        break
      case 'CHAMPION_SPECIAL_KILL':
        add(e.killerId, ts, pos, 'special')
        break
      case 'ELITE_MONSTER_KILL':
        add(e.killerId, ts, pos, 'monster')
        for (const a of e.assistingParticipantIds ?? []) add(a, ts, pos, 'monster-assist')
        break
      case 'BUILDING_KILL':
        add(e.killerId, ts, pos, 'building')
        for (const a of e.assistingParticipantIds ?? []) add(a, ts, pos, 'building-assist')
        break
      case 'TURRET_PLATE_DESTROYED':
        add(e.killerId, ts, pos, 'plate')
        break
      case 'ITEM_PURCHASED': case 'ITEM_SOLD': case 'ITEM_UNDO': {
        const id = e.participantId
        // The shop sells in base only, and to the dead as well: a purchase made dead says nothing of the walk.
        if (typeof id !== 'number' || ts < 1000 || deadAt(id, ts, spec.shopAfterRespawnMs)) break
        const team = teamOf(id)
        if (team === 100 || team === 200) add(id, ts, FOUNTAIN[team as TeamId], 'shop')
        break
      }
    }
  }
  // Minimap readings of the user's recording (never while dead: the icon is gone, a reading then is a look-alike).
  if (opts.minimap) for (const [k, arr] of Object.entries(opts.minimap)) {
    const id = Number(k)
    for (let i = 0; i + 3 < arr.length; i += 4) {
      const ts = arr[i] * 1000
      if (deadAt(id, ts)) continue
      const r = spec.minimapRadius.find(([min]) => arr[i + 3] >= min)?.[1] ?? R.minimap
      const a: Anchor = { ts, pos: { x: arr[i + 1], y: arr[i + 2] }, r, kind: 'minimap' }
      if (opts.exclude?.(id, a)) continue
      const list = out.get(id) ?? []
      list.push(a)
      out.set(id, list)
    }
  }
  // Deaths (exact, end of a life) and respawns (fountain, start of the next one).
  for (const [id, list] of lives) for (const d of list) {
    add(id, d.ts, d.pos, 'death')
    const team = teamOf(id)
    if (team === 100 || team === 200) add(id, d.respawn, FOUNTAIN[team as TeamId], 'respawn')
  }
  for (const list of out.values()) list.sort((a, b) => a.ts - b.ts)
  return out
}

/** First index with ts > ms. */
function upper(list: Anchor[], ms: number): number {
  let lo = 0, hi = list.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].ts <= ms) lo = m + 1; else hi = m }
  return lo
}

/**
 * Radius of the smallest circle around the overlap of disc(A, ra) and disc(B, rb), and its centre. When they do not
 * meet, the champion jumped (recall, teleport) between the two: the circle then covers both discs.
 */
export function lens(a: Point, ra: number, b: Point, rb: number): { centre: Point; radius: number; jump: boolean } {
  const d = dist(a, b)
  if (d < 1e-6) return { centre: a, radius: Math.min(ra, rb), jump: false }
  const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d
  const at = (s: number): Point => ({ x: a.x + ux * s, y: a.y + uy * s })
  if (d > ra + rb) {
    // Disjoint: the circle around both discs.
    const lo = -ra, hi = d + rb
    return { centre: at((lo + hi) / 2), radius: (hi - lo) / 2, jump: true }
  }
  if (d + rb <= ra) return { centre: b, radius: rb, jump: false } // B inside A
  if (d + ra <= rb) return { centre: a, radius: ra, jump: false } // A inside B
  // Overlap along the axis from A: [d − rb, ra]; the chord where both circles cross is at xc, half-width h.
  const lo = d - rb, hi = ra
  const xc = (d * d + ra * ra - rb * rb) / (2 * d)
  const h = Math.sqrt(Math.max(0, ra * ra - xc * xc))
  const c = (lo + hi) / 2
  return { centre: at(c), radius: Math.max((hi - lo) / 2, Math.hypot(h, xc - c)), jump: false }
}

/**
 * Position of a champion at `ms` from its anchors. `lifeStart` / `lifeEnd`: the bounds of the life `ms` is in (respawn
 * and next death), so that no disc crosses a death.
 */
export function estimateFromAnchors(list: Anchor[] | undefined, ms: number, lifeStart: number, lifeEnd: number, spec = POSITION_SPEC): PositionEstimate | null {
  if (!list || list.length === 0) return null
  const v = spec.speed / 1000
  const done = (pos: Point, bound: number, kind: EstimateKind, gapSec: number): PositionEstimate =>
    ({ pos, radius: Math.round(bound * spec.confidence), bound: Math.round(bound), kind, gapSec })
  const i = upper(list, ms)
  // The tightest disc on each side (an exact snapshot 20 s away can beat a killer anchor 2 s away).
  let before: { a: Anchor; r: number } | null = null
  for (let k = i - 1; k >= 0; k--) {
    const a = list[k]
    if (a.ts < lifeStart || ms - a.ts > spec.searchMs) break
    const r = a.r + v * (ms - a.ts)
    if (!before || r < before.r) before = { a, r }
    if (v * (ms - a.ts) >= (before?.r ?? Infinity)) break
  }
  let after: { a: Anchor; r: number } | null = null
  let recall: Anchor | null = null
  for (let k = i; k < list.length; k++) {
    const a = list[k]
    if (a.ts > lifeEnd || a.ts - ms > spec.searchMs) break
    // A purchase far from the last known place: the champion recalled (a jump) somewhere before it. Neither it nor
    // anything later bounds the walk backward.
    if (a.kind === 'shop' && before && dist(before.a.pos, a.pos) > spec.walkToShopMax) { recall = a; break }
    const r = a.r + v * (a.ts - ms)
    if (!after || r < after.r) after = { a, r }
    if (v * (a.ts - ms) >= (after?.r ?? Infinity)) break
  }
  if (recall && before && !after) {
    // Either still out there (walking, or channelling the recall) or already home: the radius covers both.
    const homeR = recall.r + v * (recall.ts - ms)
    const atHome = recall.ts - ms <= spec.recallLandMs
    const pos = atHome ? recall.pos : before.a.pos
    const radius = Math.max(dist(pos, before.a.pos) + before.r, dist(pos, recall.pos) + homeR)
    return done(pos, radius, 'jump', Math.min(ms - before.a.ts, recall.ts - ms) / 1000)
  }
  if (!before && !after) return null
  if (!before || !after) {
    const s = (before ?? after)!
    return done(s.a.pos, s.r, 'one-sided', Math.abs(ms - s.a.ts) / 1000)
  }
  const gapSec = Math.min(ms - before.a.ts, after.a.ts - ms) / 1000
  const L = lens(before.a.pos, before.r, after.a.pos, after.r)
  if (L.jump) {
    // A jump: the champion is on one side or the other. The nearer disc is the likelier; the radius says how unsure.
    const near = before.r <= after.r ? before : after
    return done(near.a.pos, L.radius, 'jump', gapSec)
  }
  // Point estimate: the two centres weighted by the other disc's radius (the straight walk when both anchors are exact).
  const wa = after.r, wb = before.r
  const pos = wa + wb > 0
    ? { x: (before.a.pos.x * wa + after.a.pos.x * wb) / (wa + wb), y: (before.a.pos.y * wa + after.a.pos.y * wb) / (wa + wb) }
    : before.a.pos
  // Radius around the estimate: the farthest point of the overlap from it (bounded by the overlap's circle).
  const radius = L.radius + dist(pos, L.centre)
  return { ...done(pos, radius, gapSec * 1000 <= 2000 ? 'anchored' : 'between', gapSec), spread: Math.round(dist(before.a.pos, after.a.pos)) }
}

/**
 * Whether an estimate is within `radius` of `target`, read with its confidence radius: true when inside and precise
 * enough for that size (radius ≤ max(radius, spotRadius)), false when even the confidence radius keeps it outside,
 * undefined when it cannot tell. A dead champion lies where it fell.
 */
export function nearOf(e: PositionEstimate | null | undefined, target: Point, radius: number, spec = POSITION_SPEC): boolean | undefined {
  if (!e) return undefined
  const d = dist(e.pos, target)
  if (e.kind === 'dead') return d <= radius
  if (d <= radius && e.radius <= Math.max(radius, spec.spotRadius)) return true
  if (d - e.radius > radius) return false
  return undefined
}

/** The flag the UI shows next to an engine figure (02/12): « précis / estimé / incertain ». */
export type ConfidenceFlag = 'precise' | 'estimated' | 'uncertain'

/** The UI flag of a position reading: spot → « précis », zone → « estimé », beyond → « incertain ». */
export const confidenceOfPrecision = (p: PositionPrecision): ConfidenceFlag =>
  p === 'spot' ? 'precise' : p === 'zone' ? 'estimated' : 'uncertain'

/**
 * Confidence of a stretch read on the position samples (a roam, a gank presence): precise when proven by an exact event
 * or when most samples are spot-precise, estimated when most are zone-precise, uncertain otherwise.
 */
export function stretchConfidence(posInfoAt: (id: number, ms: number) => PositionEstimate | null, id: number, fromMs: number, toMs: number, proven: boolean, stepMs = 5000, spec = POSITION_SPEC): ConfidenceFlag {
  if (proven) return 'precise'
  let n = 0, spot = 0, zone = 0
  for (let t = fromMs; t <= toMs; t += stepMs) {
    const e = posInfoAt(id, t)
    n++
    if (!e) continue
    if (e.kind === 'dead' || e.radius <= spec.spotRadius) spot++
    if (e.kind === 'dead' || e.radius <= spec.zoneRadius) zone++
  }
  if (n === 0) return 'uncertain'
  return spot / n >= 0.5 ? 'precise' : zone / n >= 0.5 ? 'estimated' : 'uncertain'
}

// ── Minimap readings (02/12) ──────────────────────────────────────────────────────────────────────────────────────

/** Per participant, flat [game second, x, y, score × 100, …] (the compact form kept in memory). */
export type MinimapPoints = Record<number, ArrayLike<number>>

const minimapRegistry = new Map<string, MinimapPoints>()

/**
 * The readings of a game's minimap, registered by the desktop's reader (electron/main/minimap/minimapStore.ts) so that
 * every ledger built for that game uses them as anchors. Nothing is registered in the renderer: there the timeline
 * estimate stays.
 */
export function setMinimapPoints(matchId: string, points: MinimapPoints | null): void {
  if (points) minimapRegistry.set(matchId, points)
  else minimapRegistry.delete(matchId)
}
export function minimapPointsOf(matchId: string | null | undefined): MinimapPoints | null {
  return matchId ? minimapRegistry.get(matchId) ?? null : null
}
