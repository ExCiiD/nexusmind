/**
 * STOPPED on 03/12 (Chief, rule 3: thresholds not reached, RAPPORT_03-12_minimap_contexte.md § 3.2 ter-quinquies):
 * kept in scripts/ only, out of the app, to resume with more recorded games.
 *
 * Wards on the minimap of a recorded game (03/12, docs/moteur/RAPPORT_03-12_minimap_contexte.md § 3). PURE: works on the
 * raw RGB frames of the minimap the reader already decodes once per second (minimapRead.ts), and on its champion
 * detections and alignment. No file, no process, no network here.
 *
 * What the recording shows: every ward of the recorder's team (the minimap draws allies in blue whatever the side),
 * and the enemy ones only when revealed (not read here). Three icons (CommunityDragon minimap/icons, embedded in
 * src/assets/game-icons/minimap): the stealth ward (yellow trinket and sight ward: « Y »), the control ward (an eye) and
 * the farsight ward (a teal diamond). About 10 px on a 332 px minimap.
 *
 * Steps:
 *  1. per frame (`wardCandidates`): pixels of the allied icon colour (the river, also blue, is far darker in red), grouped
 *     in cells, then the best zero-normalised correlation with each ward template around each group;
 *  2. after the read (`wardEvents`): candidates linked across seconds at the same place; a ward = a place held 3 s or
 *     more; it appears at its first second (or under the champion that covered the place just before: the placer,
 *     most of the time) and disappears after 3 s missing while nothing covers it; its type = the template that matched
 *     most; places held from the first minute are map structures (turrets), never wards;
 *  3. the placer: the allied champion that covered the place when it appeared, else the nearest allied champion read on
 *     the minimap at that second, with a confidence from the distances (see WARD_SPEC.owner).
 */
import { applyMap, type Detection, type PixelMap, type Rgb } from '../../electron/main/minimap/minimapCore'
import { FFMPEG_LIMITS, inputArgs, runProcess } from '../../electron/main/minimap/ffmpegFrames'
import { BARON_PIT, DRAGON_PIT, TURRETS, type Point } from '../../src/lib/microReview/geometry'

/**
 * The map's own icons (03/12, the false places of the calibration): every turret (TURRETS), the inhibitors and the
 * nexuses (Riot coordinates, ±150 units), and the two pits (the drake, the herald / baron icons).
 */
export const MAP_ICONS: readonly Point[] = [
  ...TURRETS[100], ...TURRETS[200],
  { x: 1171, y: 3571 }, { x: 3203, y: 3208 }, { x: 3452, y: 1236 }, { x: 11261, y: 13676 }, { x: 11598, y: 11667 }, { x: 13604, y: 11316 },
  { x: 1551, y: 1659 }, { x: 13258, y: 12985 },
  DRAGON_PIT, BARON_PIT,
]

export type WardKind = 'stealth' | 'control' | 'farsight'
export const WARD_KINDS: readonly WardKind[] = ['stealth', 'control', 'farsight']

export const WARD_SPEC = {
  version: 1,
  /** Allied icon colour (1080p minimap): blue fill R 40-130, G 100-190, B ≥ 165 (the river: R < 20); teal for the farsight. */
  blue: { rMin: 30, rMax: 140, gMin: 95, gMax: 200, bMin: 160, bMinusR: 70 },
  teal: { rMax: 120, gMin: 130, bMin: 120, gbGap: 45 },
  /** Grouping cell (px) and the least candidate pixels in a cell. */
  cell: 5, cellMin: 3,
  /** Icon side (px) on a 332 px minimap: scaled with the minimap side. */
  iconShare: 10 / 332,
  /** Search around a group (px) and the least correlation kept per frame. */
  search: 2, minScore: 0.5,
  /** Linking: same place within this many px; a ward holds its place this many seconds; it is gone after this many seconds missing (uncovered). */
  linkPx: 4, holdSec: 20, goneSec: 8,
  /**
   * Map structures (turrets, inhibitors, the HUD's own icons) hold their place the whole game: a 3 px cell seen in at
   * least `structureShare` of the game seconds [structureFromSec, structureToSec] is one (a stealth ward lives 90-180 s:
   * at most half of that window).
   */
  structureFromSec: 60, structureToSec: 420, structureShare: 0.8, structureCell: 3,
  /** Type: farsight when this share of the icon pixels is teal; else control when the icon is this much wider than tall (an eye). */
  tealShare: 0.4, controlAspect: 1.35,
  /** 'vote': the template that matched most often (learned templates); 'shape': teal share and aspect (CommunityDragon icons). */
  typeBy: 'shape' as 'shape' | 'vote',
  /** A champion icon covers what lies within this share of its radius (+ the link distance). */
  coverShare: 1.1,
  /** A candidate this close (px) to a map icon (MAP_ICONS) is that icon; one under any champion icon is that champion. */
  mapIconPx: 9, underChampionShare: 1.15,
  owner: {
    /** sure: the champion that covered the place, or the nearest ally within `sureMax` with the second farther than `secondMin` (map units). */
    sureMax: 700, secondMin: 1500,
    /** probable: the nearest ally within this; uncertain beyond. */
    probableMax: 1200,
    /** Look for the covering champion / the nearest ally this many seconds around the appearance. */
    aroundSec: 2,
  },
} as const

type Widen<T> = T extends number ? number : T extends object ? { [K in keyof T]: Widen<T[K]> } : T
/** The spec with its numbers widened: a calibration (or a test) can pass its own values. */
export type WardSpec = Widen<typeof WARD_SPEC>

/** A ward template: the opaque pixels of the icon (alpha ≥ 128) scaled to `size`, centred values. */
export interface WardTemplate { kind: WardKind; r: number; dx: Int16Array; dy: Int16Array; v: Float32Array; n: number; norm: number }

/** From an RGBA icon already scaled to `size` × `size`. */
export function makeWardTemplate(kind: WardKind, rgba: { w: number; h: number; data: Uint8Array }): WardTemplate {
  const D = rgba.w
  const dx: number[] = [], dy: number[] = [], vals: number[] = []
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
    const i = (y * D + x) * 4
    if (rgba.data[i + 3] < 128) continue
    dx.push(x - (D >> 1)); dy.push(y - (D >> 1)); vals.push(rgba.data[i], rgba.data[i + 1], rgba.data[i + 2])
  }
  const n = vals.length
  const mean = vals.reduce((s, x) => s + x, 0) / Math.max(1, n)
  const v = new Float32Array(vals.map((x) => x - mean))
  let norm = 0
  for (const x of v) norm += x * x
  return { kind, r: D >> 1, dx: Int16Array.from(dx), dy: Int16Array.from(dy), v, n, norm: Math.sqrt(norm) }
}

/**
 * A template learned from the recordings (scripts/minimap-ward-templates.ts): the mean look of the icon on the recorded
 * minimap, a square patch; only its centre disc of `radius` px is compared (the ground around it varies).
 */
export function makeLearnedTemplate(kind: WardKind, rgba: { w: number; h: number; data: Uint8Array }, radius: number): WardTemplate {
  const D = rgba.w, c = D >> 1
  const dx: number[] = [], dy: number[] = [], vals: number[] = []
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
    if ((x - c) ** 2 + (y - c) ** 2 > radius * radius) continue
    const i = (y * D + x) * 4
    dx.push(x - c); dy.push(y - c); vals.push(rgba.data[i], rgba.data[i + 1], rgba.data[i + 2])
  }
  const n = vals.length
  const mean = vals.reduce((a, v) => a + v, 0) / Math.max(1, n)
  const v = new Float32Array(vals.map((x) => x - mean))
  let norm = 0
  for (const x of v) norm += x * x
  return { kind, r: radius, dx: Int16Array.from(dx), dy: Int16Array.from(dy), v, n, norm: Math.sqrt(norm) }
}

function zncc(frame: Rgb, t: WardTemplate, cx: number, cy: number): number {
  const { w, h, data } = frame
  if (cx - t.r < 0 || cy - t.r < 0 || cx + t.r >= w || cy + t.r >= h) return -1
  let si = 0, sii = 0, sti = 0
  for (let k = 0, q = 0; k < t.dx.length; k++, q += 3) {
    const j = ((cy + t.dy[k]) * w + cx + t.dx[k]) * 3
    const a = data[j], b = data[j + 1], c = data[j + 2]
    si += a + b + c; sii += a * a + b * b + c * c
    sti += a * t.v[q] + b * t.v[q + 1] + c * t.v[q + 2]
  }
  const vi = sii - (si * si) / t.n
  return vi > 1 && t.norm > 0 ? sti / (Math.sqrt(vi) * t.norm) : -1
}

/**
 * One ward-like icon in one frame: pixel position, best template and its score, and the shape and colour of the icon
 * pixels around it (bounding box `w` × `h` of the allied-colour pixels within 6 px, `teal` = share of them teal),
 * which separate the eye (control ward: wider than tall) from the « Y » and the teal farsight better than the templates.
 */
export interface WardCandidate {
  x: number; y: number; kind: WardKind; score: number; w?: number; h?: number; teal?: number
  /** Mean luminance of the ring around the icon at this second (VisionMap.ring): the fog it lifts. */
  lum?: number
}

/**
 * Track 1 of the calibration (03/12): a ward lifts the fog around it (a disc of ~20 px on a 332 px minimap), a minion or
 * a ping barely. The map of luminance is kept per 4 × 4 block; `floor` is the darkest each block has been in the game
 * (its fogged look). A place whose ring stays well above its floor while it holds is lit by something that stays there.
 */
export class VisionMap {
  readonly B = 4
  readonly cw: number
  readonly ch: number
  readonly now: Float32Array
  readonly floor: Float32Array
  constructor(readonly w: number, readonly h: number) {
    this.cw = Math.ceil(w / this.B); this.ch = Math.ceil(h / this.B)
    this.now = new Float32Array(this.cw * this.ch)
    this.floor = new Float32Array(this.cw * this.ch).fill(255)
  }
  update(frame: Rgb): void {
    this.now.fill(0)
    const n = new Uint16Array(this.cw * this.ch)
    for (let y = 0; y < frame.h; y++) for (let x = 0; x < frame.w; x++) {
      const i = (y * frame.w + x) * 3
      const c = ((y / this.B) | 0) * this.cw + ((x / this.B) | 0)
      this.now[c] += 0.299 * frame.data[i] + 0.587 * frame.data[i + 1] + 0.114 * frame.data[i + 2]; n[c]++
    }
    for (let c = 0; c < this.now.length; c++) { this.now[c] /= Math.max(1, n[c]); if (this.now[c] < this.floor[c]) this.floor[c] = this.now[c] }
  }
  /** Mean of `map` over the blocks of the ring [r0, r1] px around (x, y). */
  ring(x: number, y: number, map: Float32Array = this.now, r0 = 7, r1 = 16): number {
    let s = 0, n = 0
    const b0x = Math.max(0, Math.floor((x - r1) / this.B)), b1x = Math.min(this.cw - 1, Math.ceil((x + r1) / this.B))
    const b0y = Math.max(0, Math.floor((y - r1) / this.B)), b1y = Math.min(this.ch - 1, Math.ceil((y + r1) / this.B))
    for (let by = b0y; by <= b1y; by++) for (let bx = b0x; bx <= b1x; bx++) {
      const d = Math.hypot(bx * this.B + this.B / 2 - x, by * this.B + this.B / 2 - y)
      if (d < r0 || d > r1) continue
      s += map[by * this.cw + bx]; n++
    }
    return n ? s / n : 0
  }
}

const isBlue = (r: number, g: number, b: number, s: WardSpec) => r >= s.blue.rMin && r <= s.blue.rMax && g >= s.blue.gMin && g <= s.blue.gMax && b >= s.blue.bMin && b - r >= s.blue.bMinusR
const isTeal = (r: number, g: number, b: number, s: WardSpec) => r <= s.teal.rMax && g >= s.teal.gMin && b >= s.teal.bMin && Math.abs(g - b) <= s.teal.gbGap && g - r >= 60
export const isAllyIcon = (r: number, g: number, b: number, s: WardSpec = WARD_SPEC): boolean => isBlue(r, g, b, s) || isTeal(r, g, b, s)

/** Shape and colour of the allied-colour pixels within `R` px of (cx, cy). */
function shapeAt(frame: Rgb, cx: number, cy: number, s: WardSpec, R = 6): { w: number; h: number; teal: number } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0, t = 0
  for (let y = Math.max(0, cy - R); y <= Math.min(frame.h - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(frame.w - 1, cx + R); x++) {
    const i = (y * frame.w + x) * 3
    const r = frame.data[i], g = frame.data[i + 1], b = frame.data[i + 2]
    const tl = isTeal(r, g, b, s)
    if (!tl && !isBlue(r, g, b, s)) continue
    n++; if (tl) t++
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
  }
  return n ? { w: x1 - x0 + 1, h: y1 - y0 + 1, teal: Math.round((t / n) * 100) / 100 } : { w: 0, h: 0, teal: 0 }
}

/** Step 1: the ward-like icons of one minimap frame. */
export function wardCandidates(frame: Rgb, templates: WardTemplate[], s: WardSpec = WARD_SPEC, minScore: number = s.minScore, vision?: VisionMap): WardCandidate[] {
  const { w, h, data } = frame
  const cw = Math.ceil(w / s.cell), ch = Math.ceil(h / s.cell)
  const cnt = new Uint16Array(cw * ch), sx = new Float32Array(cw * ch), sy = new Float32Array(cw * ch)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3
    if (!isAllyIcon(data[i], data[i + 1], data[i + 2], s)) continue
    const c = ((y / s.cell) | 0) * cw + ((x / s.cell) | 0)
    cnt[c]++; sx[c] += x; sy[c] += y
  }
  const centres: Array<{ x: number; y: number }> = []
  for (let c = 0; c < cnt.length; c++) {
    if (cnt[c] < s.cellMin) continue
    const p = { x: Math.round(sx[c] / cnt[c]), y: Math.round(sy[c] / cnt[c]) }
    if (!centres.some((q) => Math.abs(q.x - p.x) <= s.cell && Math.abs(q.y - p.y) <= s.cell)) centres.push(p)
  }
  const out: WardCandidate[] = []
  for (const p of centres) {
    let best: WardCandidate | null = null
    for (let yy = p.y - s.search; yy <= p.y + s.search; yy++) for (let xx = p.x - s.search; xx <= p.x + s.search; xx++) {
      for (const t of templates) {
        const sc = zncc(frame, t, xx, yy)
        if (!best || sc > best.score) best = { x: xx, y: yy, kind: t.kind, score: sc }
      }
    }
    if (best && best.score >= minScore && !out.some((q) => Math.abs(q.x - best!.x) <= s.linkPx && Math.abs(q.y - best!.y) <= s.linkPx)) out.push({ ...best, ...shapeAt(frame, best.x, best.y, s), ...(vision ? { lum: Math.round(vision.ring(best.x, best.y)) } : {}) })
  }
  return out
}

// ── Step 2-3: events ───────────────────────────────────────────────────────────────────────────────────────────────

export type OwnerConfidence = 'sure' | 'probable' | 'uncertain'
export interface WardEvent {
  /** Game seconds: first seen, last seen (null when still there at the end of the video). */
  fromSec: number
  toSec: number | null
  /** The place was covered by an allied champion just before it appeared: the ward was put down under it (earlier than fromSec). */
  covered: boolean
  /** Map position (exact to ~1 px ≈ 45 units) and type. */
  pos: { x: number; y: number }
  /** Pixel position on the minimap crop (calibration: where to cut the icon). */
  px?: { x: number; y: number }
  kind: WardKind
  /** Share of its seconds the type template won (0-1). */
  kindShare: number
  /** The placer (participantId) and how sure; null when no ally was read around. */
  owner: number | null
  ownerConfidence: OwnerConfidence
  /** Distance of the placer and of the second nearest ally at the appearance (map units), null when unknown. */
  ownerDist: number | null
  secondDist: number | null
}

interface Track { pts: Array<WardCandidate & { sec: number }>; last: number; x: number; y: number }

/**
 * Step 2-3: ward events from the candidates of each video second. `offsetSec`: video second = game second + offset.
 * `allies`: participant ids of the recorder's team. `champRadiusPx`: the champion icon radius on this minimap.
 */
export function wardEvents(
  candidates: Map<number, WardCandidate[]>, champs: Map<number, Detection[]>, map: PixelMap, offsetSec: number,
  allies: readonly number[], champRadiusPx: number, s: WardSpec = WARD_SPEC,
): WardEvent[] {
  const secs = [...candidates.keys()].sort((a, b) => a - b)
  const lastSec = Math.max(0, ...secs, ...champs.keys())
  const coverR = champRadiusPx * s.coverShare + s.linkPx
  const coveredAt = (sec: number, x: number, y: number): number | null => {
    for (const d of champs.get(sec) ?? []) if (allies.includes(d.pid) && (d.x - x) ** 2 + (d.y - y) ** 2 <= coverR * coverR) return d.pid
    return null
  }
  const anyCover = (sec: number, x: number, y: number) => (champs.get(sec) ?? []).some((d) => (d.x - x) ** 2 + (d.y - y) ** 2 <= coverR * coverR)

  // Structures: the cells held most of [structureFromSec, structureToSec] (game seconds), and their neighbours.
  const C = s.structureCell
  const key = (x: number, y: number) => `${Math.round(x / C)},${Math.round(y / C)}`
  const seen = new Map<string, number>()
  let window = 0
  for (let g = s.structureFromSec; g <= s.structureToSec; g++) {
    const list = candidates.get(g + offsetSec)
    window++
    const cells = new Set((list ?? []).map((c) => key(c.x, c.y)))
    for (const k of cells) seen.set(k, (seen.get(k) ?? 0) + 1)
  }
  const structure = new Set<string>()
  for (const [k, n] of seen) if (n >= s.structureShare * window) {
    const [cx, cy] = k.split(',').map(Number)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) structure.add(`${cx + dx},${cy + dy}`)
  }
  // The map's icons, by their map position (the inverse of the pixel map).
  const iconPx = MAP_ICONS.map((p) => ({ x: (p.x - map.bx) / map.ax, y: (p.y - map.by) / map.ay }))
  const underR = champRadiusPx * s.underChampionShare
  const isStructure = (x: number, y: number) => structure.has(key(x, y)) || iconPx.some((p) => Math.abs(p.x - x) <= s.mapIconPx && Math.abs(p.y - y) <= s.mapIconPx)
  const underChampion = (sec: number, x: number, y: number) => (champs.get(sec) ?? []).some((d) => (d.x - x) ** 2 + (d.y - y) ** 2 <= underR * underR)

  const open: Track[] = []
  const done: Track[] = []
  for (let sec = secs[0] ?? 0; sec <= lastSec; sec++) {
    const list = (candidates.get(sec) ?? []).filter((c) => !isStructure(c.x, c.y) && !underChampion(sec, c.x, c.y))
    const used = new Set<number>()
    for (const t of open) {
      let k = -1, bd = Infinity
      list.forEach((c, i) => { if (used.has(i)) return; const d = Math.max(Math.abs(c.x - t.x), Math.abs(c.y - t.y)); if (d <= s.linkPx && d < bd) { bd = d; k = i } })
      if (k >= 0) { used.add(k); const c = list[k]; t.pts.push({ sec, ...c }); t.last = sec }
    }
    list.forEach((c, i) => { if (!used.has(i)) open.push({ pts: [{ sec, ...c }], last: sec, x: c.x, y: c.y }) })
    // Close the tracks missing for goneSec seconds while nothing covers their place.
    for (let i = open.length - 1; i >= 0; i--) {
      const t = open[i]
      if (sec - t.last < s.goneSec) continue
      let uncovered = 0
      for (let q = t.last + 1; q <= sec; q++) if (!anyCover(q, t.x, t.y)) uncovered++
      if (uncovered >= s.goneSec || sec - t.last > 60) { done.push(t); open.splice(i, 1) }
    }
  }
  done.push(...open)

  const med = (xs: number[]) => { const a = [...xs].sort((p, q) => p - q); return a.length ? a[a.length >> 1] : 0 }
  const toMap = (x: number, y: number) => applyMap(map, x, y)
  const out: WardEvent[] = []
  for (const t of done.sort((a, b) => a.pts[0].sec - b.pts[0].sec)) {
    const span = t.last - t.pts[0].sec + 1
    if (span < s.holdSec || t.pts.length < Math.min(s.holdSec, span) * 0.5) continue
    const fromSec = t.pts[0].sec - offsetSec
    // Type from the icon's shape and colour over its seconds (the template votes as a last resort).
    const teal = med(t.pts.map((p) => p.teal ?? 0)), aspect = med(t.pts.map((p) => (p.h ? (p.w ?? 0) / p.h : 0)))
    const votes: Record<WardKind, number> = { stealth: 0, control: 0, farsight: 0 }
    for (const p of t.pts) votes[p.kind]++
    const hasShape = t.pts.some((p) => p.h != null)
    const kind: WardKind = !hasShape || s.typeBy === 'vote' ? (Object.keys(votes) as WardKind[]).sort((a, b) => votes[b] - votes[a])[0]
      : teal >= s.tealShare ? 'farsight' : aspect >= s.controlAspect ? 'control' : 'stealth'
    const first = t.pts[0].sec
    let coverer: number | null = null
    for (let q = first - 1; q >= first - 1 - s.owner.aroundSec && coverer == null; q--) coverer = coveredAt(q, t.x, t.y)
    if (coverer == null) coverer = coveredAt(first, t.x, t.y)
    const pos = toMap(t.x, t.y)
    const near: Array<{ pid: number; d: number }> = []
    for (const pid of allies) {
      let best = Infinity
      for (let q = first - s.owner.aroundSec; q <= first + s.owner.aroundSec; q++) {
        const d = champs.get(q)?.find((x) => x.pid === pid)
        if (d) { const p = toMap(d.x, d.y); best = Math.min(best, Math.hypot(p.x - pos.x, p.y - pos.y)) }
      }
      if (Number.isFinite(best)) near.push({ pid, d: best })
    }
    near.sort((a, b) => a.d - b.d)
    const o = s.owner
    let owner: number | null = null, conf: OwnerConfidence = 'uncertain'
    if (coverer != null) { owner = coverer; conf = 'sure' }
    else if (near.length) {
      owner = near[0].pid
      conf = near[0].d <= o.sureMax && (near[1]?.d ?? Infinity) > o.secondMin ? 'sure' : near[0].d <= o.probableMax ? 'probable' : 'uncertain'
    }
    const ownDist = owner == null ? null : near.find((x) => x.pid === owner)?.d ?? null
    const second = near.find((x) => x.pid !== owner)?.d ?? null
    const ended = t.last >= lastSec - 1
    out.push({
      fromSec, toSec: ended ? null : t.last - offsetSec, covered: coverer != null, pos: { x: Math.round(pos.x), y: Math.round(pos.y) }, px: { x: t.x, y: t.y }, kind,
      kindShare: Math.round((votes[kind] / t.pts.length) * 100) / 100, owner, ownerConfidence: conf,
      ownerDist: ownDist == null ? null : Math.round(ownDist), secondDist: second == null ? null : Math.round(second),
    })
  }
  return out
}

/** A still image with its transparency (a ward icon, 03/12), scaled to `size` × `size`, raw RGBA. */
export async function decodeIconRgba(ffmpeg: string, file: string, size: number): Promise<{ w: number; h: number; data: Uint8Array } | null> {
  const chunks: Buffer[] = []
  let bytes = 0
  const r = await runProcess(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...inputArgs(file), '-frames:v', '1', '-vf', `scale=${size}:${size}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'],
    { timeoutMs: FFMPEG_LIMITS.iconMs, stdout: (d) => { bytes += d.length; if (bytes <= size * size * 4) chunks.push(d) } }).done
  if (r.killed || r.error) return null
  const b = Buffer.concat(chunks)
  return b.length === size * size * 4 ? { w: size, h: size, data: new Uint8Array(b) } : null
}
