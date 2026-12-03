/**
 * Minion waves on the minimap of a recorded game (03/12, docs/moteur/RAPPORT_03-12_minimap_contexte.md § 4). PURE: works
 * on decoded frames, the champions already read and the pixel map of the reader. Kept in scripts/ until its thresholds
 * (§ 4.1) are met; only then does it move into the reader.
 *
 * Per frame: blue (ally) and red (enemy) dots of 3-4 px, minus the champions' icons, the turret icons and whatever stays
 * put (wards, icons, text); each dot goes to its lane and the wave front of a team is its deepest minion past the median
 * line (`medianLineDepth`, the line of the prio rule).
 */
import { applyMap, type Detection, type PixelMap, type Rgb } from '../../electron/main/minimap/minimapCore'
import { TURRETS, inBaseBox, laneOf, type Point, type TeamId } from '../../src/lib/microReview/geometry'
import { medianLineDepth } from '../../src/lib/microReview/sessionSheetRules'

export const WAVE_SPEC = {
  /** Ally minion: blue ≥ bMin and blue − red ≥ bOverR; enemy minion: red ≥ rMin and red − green ≥ rOverG. */
  ally: { bMin: 150, bOverR: 60 },
  enemy: { rMin: 150, rOverG: 70 },
  /** Looser colours for learning the fixed pixels (03/12): icons that flicker around the minion thresholds still count. */
  staticAlly: { bMin: 100, bOverR: 30 },
  staticEnemy: { rMin: 100, rOverG: 35 },
  /** A dot or a few touching dots: bounding box ≤ maxBox px, at least minArea px. */
  maxBox: 12,
  minArea: 2,
  /** Area ≥ minFill × box. Off (03/12): 0.4 dropped touching minions (M1 86 → 75 %) and did not remove the false ones. */
  minFill: 0,
  /** Champion icons (radius + pad) and turret icons (± pad px) are not minions. */
  champPad: 3,
  turretPad: 9,
  /** A pixel lit in ≥ staticShare of the last staticSec frames is part of the map (ward, icon, text), not a minion. */
  staticSec: 90,
  /** 0.5 (03/12): at 0.8 the turret icons of some recordings flicker below the share and pass for minions. */
  staticShare: 0.5,
  /** From the 5th frame of the game: no minion is out before 0:30, so the icons are learned first. */
  staticMinFrames: 5,
  /** A dot touching (≤ this many px) a fixed pixel is a piece of an icon whose edge flickers with the video compression. */
  staticNearPx: 2,
  /** The minimap's own border: dots within this many px of the edge are not read (03/12, corner artefacts). */
  edgePx: 3,
} as const
type Widen<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? Widen<T[K]> : T[K] }
export type WaveSpec = Widen<typeof WAVE_SPEC>

export type WaveTeam = 'ally' | 'enemy'
export type WaveLane = 'TOP' | 'MID' | 'BOT'
export const WAVE_LANES: readonly WaveLane[] = ['TOP', 'MID', 'BOT']
export interface Minion { px: number; py: number; team: WaveTeam; pos: Point; lane: WaveLane | null }

/** Presence of the colour masks over the last frames, per pixel. */
export class StaticMask {
  private ring: Uint8Array[] = []
  private count: Uint16Array
  constructor(readonly w: number, readonly h: number, private len: number = WAVE_SPEC.staticSec) { this.count = new Uint16Array(w * h) }
  push(mask: Uint8Array): void {
    for (let i = 0; i < mask.length; i++) if (mask[i]) this.count[i]++
    this.ring.push(mask)
    if (this.ring.length > this.len) { const old = this.ring.shift()!; for (let i = 0; i < old.length; i++) if (old[i]) this.count[i]-- }
  }
  isStatic(i: number, share: number = WAVE_SPEC.staticShare, minFrames: number = WAVE_SPEC.staticMinFrames): boolean {
    return this.ring.length >= minFrames && this.count[i] >= share * this.ring.length
  }
}

/** 0 = nothing, 1 = ally colour, 2 = enemy colour. */
export function waveMask(f: Rgb, s: WaveSpec = WAVE_SPEC, loose = false): Uint8Array {
  const a = loose ? s.staticAlly : s.ally, e = loose ? s.staticEnemy : s.enemy
  const m = new Uint8Array(f.w * f.h)
  for (let i = 0, o = 0; i < m.length; i++, o += 3) {
    const r = f.data[o], g = f.data[o + 1], b = f.data[o + 2]
    if (b >= a.bMin && b - r >= a.bOverR) m[i] = 1
    else if (r >= e.rMin && r - g >= e.rOverG) m[i] = 2
  }
  return m
}

/** The turrets' places on the minimap, through the inverse of the pixel map. */
export const turretPixels = (map: PixelMap): Point[] => ([100, 200] as TeamId[]).flatMap((t) => TURRETS[t].map((p) => ({ x: (p.x - map.bx) / map.ax, y: (p.y - map.by) / map.ay })))

/** Whether a fixed pixel lies within staticNearPx of the box. */
function nearStatic(stat: StaticMask, w: number, h: number, x0: number, y0: number, x1: number, y1: number, s: WaveSpec): boolean {
  const d = s.staticNearPx
  for (let y = Math.max(0, y0 - d); y <= Math.min(h - 1, y1 + d); y++) for (let x = Math.max(0, x0 - d); x <= Math.min(w - 1, x1 + d); x++) {
    if (stat.isStatic(y * w + x, s.staticShare, s.staticMinFrames)) return true
  }
  return false
}

// ── Champion rings (03/12, second pass) ──────────────────────────────────────────────────────────────────────────────
// Each champion icon is circled by a blue (ally) or red (enemy) ring that breaks into 2 × 2 px pieces, the size of a
// minion. The ring is found in the frame itself (centre ± 4 px around the read champion, radius around the icon's, and
// rings of champions the reader missed through a circle vote), then the whole disc is erased before reading minions.

export const RING_SPEC = {
  /** Radii tried around the icon radius of the reader. */
  radiusSpan: 3,
  /** Centre search around a read champion. */
  searchPx: 4,
  angles: 48,
  /** Ring kept when (coloured share on the circle) − (coloured share 4 px outside) ≥ minScore. */
  minScore: 0.3,
  outsidePx: 4,
  /** Circle vote over the whole frame for unread champions: smoothed votes (5 × 5) ≥ minVotes. */
  vote: true,
  voteAngles: 32,
  minVotes: 40,
  /** At most this many vote peaks checked per frame (the strongest). */
  maxVoteRings: 12,
  /** Erased disc: radius + erasePad. */
  erasePad: 2,
  /** A champion read this second whose ring is not found (icon at the edge, icons on top of each other): its disc is erased all the same. */
  fallbackErase: true,
}
export type RingSpec = typeof RING_SPEC
export interface Ring { x: number; y: number; r: number; score: number }

/** Integer offsets of the circle samples at r − 0.5 and r + 0.5, per radius and number of angles (computed once). */
const circleTables = new Map<string, Int16Array>()
function circleOf(r: number, n: number): Int16Array {
  const key = `${r}:${n}`
  let t = circleTables.get(key)
  if (!t) {
    t = new Int16Array(n * 4)
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n, c = Math.cos(a), si = Math.sin(a)
      t[4 * k] = Math.round((r - 0.5) * c); t[4 * k + 1] = Math.round((r - 0.5) * si)
      t[4 * k + 2] = Math.round((r + 0.5) * c); t[4 * k + 3] = Math.round((r + 0.5) * si)
    }
    circleTables.set(key, t)
  }
  return t
}

const ringSample = (m: Uint8Array, w: number, h: number, cx: number, cy: number, r: number, n: number): number => {
  const t = circleOf(r, n)
  let hit = 0
  for (let k = 0; k < n; k++) {
    for (let q = 0; q < 2; q++) {
      const x = cx + t[4 * k + 2 * q], y = cy + t[4 * k + 2 * q + 1]
      if (x >= 0 && y >= 0 && x < w && y < h && m[y * w + x]) { hit++; break }
    }
  }
  return hit / n
}

/** Best ring around (x0, y0) within ± search px and radius R ± span (centres every 2 px, then ± 1 px around the best); null when none scores. */
function fitRing(m: Uint8Array, w: number, h: number, x0: number, y0: number, R: number, search: number, s: RingSpec): Ring | null {
  const score = (cx: number, cy: number, r: number) => ringSample(m, w, h, cx, cy, r, s.angles) - ringSample(m, w, h, cx, cy, r + s.outsidePx, s.angles)
  let top = { x: Math.round(x0), y: Math.round(y0), r: R, score: -Infinity }
  for (let dy = -search; dy <= search; dy += 2) for (let dx = -search; dx <= search; dx += 2) for (let r = R - s.radiusSpan; r <= R + s.radiusSpan; r++) {
    const cx = Math.round(x0) + dx, cy = Math.round(y0) + dy, v = score(cx, cy, r)
    if (v > top.score) top = { x: cx, y: cy, r, score: v }
  }
  const c0 = { ...top }
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (let r = Math.max(R - s.radiusSpan, c0.r - 1); r <= Math.min(R + s.radiusSpan, c0.r + 1); r++) {
    if (!dx && !dy && r === c0.r) continue
    const v = score(c0.x + dx, c0.y + dy, r)
    if (v > top.score) top = { x: c0.x + dx, y: c0.y + dy, r, score: v }
  }
  return top.score >= s.minScore ? top : null
}

/** The champion rings of a frame, from the loose colour mask `m` (static pixels already cleared). */
export function ringsOf(m: Uint8Array, w: number, h: number, champs: readonly Detection[], champR: number, s: RingSpec = RING_SPEC, champsNow: readonly Detection[] = []): Ring[] {
  const out: Ring[] = []
  const known = (x: number, y: number) => out.some((r) => (r.x - x) ** 2 + (r.y - y) ** 2 <= (champR * 0.8) ** 2)
  // The same champion read at neighbouring seconds: one fit per place.
  const starts: Detection[] = []
  for (const d of champs) if (!starts.some((q) => (q.x - d.x) ** 2 + (q.y - d.y) ** 2 <= 9)) starts.push(d)
  for (const d of starts) { const r = fitRing(m, w, h, d.x, d.y, champR, s.searchPx, s); if (r && !known(r.x, r.y)) out.push(r) }
  if (s.fallbackErase) for (const d of champsNow) if (!known(d.x, d.y)) out.push({ x: Math.round(d.x), y: Math.round(d.y), r: champR, score: 0 })
  if (!s.vote) return out
  const votes = new Int32Array(w * h)
  const dirs = Array.from({ length: s.voteAngles }, (_, k) => [Math.cos((2 * Math.PI * k) / s.voteAngles), Math.sin((2 * Math.PI * k) / s.voteAngles)])
  for (let i = 0; i < m.length; i++) {
    if (!m[i]) continue
    const x = i % w, y = (i - x) / w
    for (const [c, si] of dirs) { const cx = Math.round(x - champR * c), cy = Math.round(y - champR * si); if (cx >= 0 && cy >= 0 && cx < w && cy < h) votes[cy * w + cx]++ }
  }
  // 5 × 5 sums, then local maxima above the bar, each checked as a ring.
  const sum = (x: number, y: number) => { let t = 0; for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++) for (let xx = Math.max(0, x - 2); xx <= Math.min(w - 1, x + 2); xx++) t += votes[yy * w + xx]; return t }
  const peaks: Array<{ x: number; y: number; v: number }> = []
  for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) {
    if (votes[y * w + x] === 0) continue
    const v = sum(x, y)
    if (v >= s.minVotes && !known(x, y)) peaks.push({ x, y, v })
  }
  peaks.sort((a, b) => b.v - a.v)
  const picked: typeof peaks = []
  for (const p of peaks) { if (picked.length >= s.maxVoteRings) break; if (!picked.some((q) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= champR * champR)) picked.push(p) }
  for (const p of picked) { const r = fitRing(m, w, h, p.x, p.y, champR, 2, { ...s, radiusSpan: 1 }); if (r && !known(r.x, r.y)) out.push(r) }
  return out
}

/** Clears the mask inside each ring (radius + erasePad). */
export function eraseRings(mask: Uint8Array, w: number, h: number, rings: readonly Ring[], s: RingSpec = RING_SPEC): void {
  for (const r of rings) {
    const R = r.r + s.erasePad
    for (let y = Math.max(0, r.y - R); y <= Math.min(h - 1, r.y + R); y++) for (let x = Math.max(0, r.x - R); x <= Math.min(w - 1, r.x + R); x++) {
      if ((x - r.x) ** 2 + (y - r.y) ** 2 <= R * R) mask[y * w + x] = 0
    }
  }
}

/** A coloured dot (or a few touching ones) of a frame, before the champion and turret exclusions. */
export interface Dot { px: number; py: number; team: WaveTeam; n: number; bw: number; bh: number }

/** The dots of one frame from its two colour masks, against the fixed pixels of `stat`, rings erased when asked. */
function dotsFromMasks(mask: Uint8Array, loose: Uint8Array, w: number, h: number, stat: StaticMask, s: WaveSpec, rings?: { champs: readonly Detection[]; champR: number; spec?: RingSpec; now?: readonly Detection[] }, ringsOut?: Ring[]): Dot[] {
  if (rings) {
    const m = loose.slice()
    for (let i = 0; i < m.length; i++) if (m[i] && stat.isStatic(i, s.staticShare, s.staticMinFrames)) m[i] = 0
    const found = ringsOf(m, w, h, rings.champs, rings.champR, rings.spec, rings.now)
    eraseRings(mask, w, h, found, rings.spec)
    if (ringsOut) ringsOut.push(...found)
  }
  const seen = new Uint8Array(w * h)
  const out: Dot[] = []
  const stack: number[] = []
  for (let i0 = 0; i0 < mask.length; i0++) {
    if (!mask[i0] || seen[i0] || stat.isStatic(i0, s.staticShare, s.staticMinFrames)) continue
    const team = mask[i0]
    let minX = w, maxX = 0, minY = h, maxY = 0, n = 0, sx = 0, sy = 0
    stack.length = 0
    stack.push(i0); seen[i0] = 1
    while (stack.length) {
      const i = stack.pop()!
      const x = i % w, y = (i - x) / w
      n++; sx += x; sy += y
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y
      for (const j of [i - 1, i + 1, i - w, i + w]) {
        if (j < 0 || j >= mask.length || seen[j] || mask[j] !== team || stat.isStatic(j, s.staticShare, s.staticMinFrames)) continue
        if ((j === i - 1 && x === 0) || (j === i + 1 && x === w - 1)) continue
        seen[j] = 1; stack.push(j)
      }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1
    if (n < s.minArea || bw > s.maxBox || bh > s.maxBox) continue
    if (s.staticNearPx > 0 && nearStatic(stat, w, h, minX, minY, maxX, maxY, s)) continue
    if (minX < s.edgePx || minY < s.edgePx || maxX >= w - s.edgePx || maxY >= h - s.edgePx) continue
    out.push({ px: Math.round((sx / n) * 10) / 10, py: Math.round((sy / n) * 10) / 10, team: team === 1 ? 'ally' : 'enemy', n, bw, bh })
  }
  return out
}

/**
 * The dots of a frame, against the PAST frames only. `stat` is updated with this frame first (same instance for the whole
 * video). With `rings` (the champions read at this second and the icon radius), the champion rings are erased first.
 */
export function dotsOf(f: Rgb, stat: StaticMask, s: WaveSpec = WAVE_SPEC, rings?: { champs: readonly Detection[]; champR: number; spec?: RingSpec }, ringsOut?: Ring[]): Dot[] {
  const loose = waveMask(f, s, true)
  stat.push(loose)
  return dotsFromMasks(waveMask(f, s), loose, f.w, f.h, stat, s, rings, ringsOut)
}

/**
 * The dots of a video read after the game (03/12): each frame is judged against the fixed pixels of a window CENTRED on
 * it (staticSec / 2 before and after). With a window of past frames only, an icon that appears (the turret icons ~14 s
 * into the game, a new plate count) passes for minions until it has been there as long as it was missing. Frames come
 * out staticSec / 2 seconds late; `flush` gives the last ones.
 */
export class WaveReader {
  private stat: StaticMask
  private queue: Array<{ sec: number; mask: Uint8Array; loose: Uint8Array; champs: readonly Detection[]; now: readonly Detection[] }> = []
  private half: number
  constructor(readonly w: number, readonly h: number, private champR: number, private s: WaveSpec = WAVE_SPEC, private rings: RingSpec | null = RING_SPEC) {
    this.half = Math.floor(s.staticSec / 2)
    this.stat = new StaticMask(w, h, 2 * this.half + 1)
  }
  /** `champs`: the champions read around this second (ring search starts); `now`: those read at this very second. */
  push(f: Rgb, sec: number, champs: readonly Detection[], now: readonly Detection[] = champs): Array<{ sec: number; dots: Dot[]; rings: Ring[] }> {
    const loose = waveMask(f, this.s, true)
    this.stat.push(loose)
    this.queue.push({ sec, mask: waveMask(f, this.s), loose, champs, now })
    return this.queue.length > this.half ? [this.judge(this.queue.shift()!)] : []
  }
  flush(): Array<{ sec: number; dots: Dot[]; rings: Ring[] }> { return this.queue.splice(0).map((q) => this.judge(q)) }
  private judge(q: { sec: number; mask: Uint8Array; loose: Uint8Array; champs: readonly Detection[]; now: readonly Detection[] }) {
    const rings: Ring[] = []
    const dots = dotsFromMasks(q.mask, q.loose, this.w, this.h, this.stat, this.s, this.rings ? { champs: q.champs, champR: this.champR, spec: this.rings, now: q.now } : undefined, rings)
    return { sec: q.sec, dots, rings }
  }
}

/** The minions among the dots: not on a champion's icon nor a turret's, placed on the map and on their lane. */
export function minionsOfDots(dots: readonly Dot[], champs: readonly Detection[], champR: number, map: PixelMap, turretsPx: readonly Point[], s: WaveSpec = WAVE_SPEC): Minion[] {
  const cR = champR + s.champPad
  const out: Minion[] = []
  for (const d of dots) {
    if (d.n < s.minFill * d.bw * d.bh) continue
    if (champs.some((c) => (c.x - d.px) ** 2 + (c.y - d.py) ** 2 <= cR * cR)) continue
    if (turretsPx.some((t) => Math.abs(t.x - d.px) <= s.turretPad && Math.abs(t.y - d.py) <= s.turretPad)) continue
    const pos = applyMap(map, d.px, d.py)
    const lb = laneOf(pos)
    const lane = lb === 'JUNGLE' || inBaseBox(pos, 100) || inBaseBox(pos, 200) ? null : lb
    out.push({ px: d.px, py: d.py, team: d.team, pos: { x: Math.round(pos.x), y: Math.round(pos.y) }, lane })
  }
  return out
}

/** Both steps on one frame. */
export function minionsOf(f: Rgb, champs: readonly Detection[], champR: number, map: PixelMap, turretsPx: readonly Point[], stat: StaticMask, s: WaveSpec = WAVE_SPEC): Minion[] {
  return minionsOfDots(dotsOf(f, stat, s), champs, champR, map, turretsPx, s)
}

export interface LaneFront { ally: number | null; enemy: number | null; nAlly: number; nEnemy: number }

/**
 * The wave fronts of one frame: for each lane, the deepest ally minion past the median line seen from the recorder's
 * team, and the deepest enemy minion seen from the other team (positive = past the line, toward the other side).
 */
export function waveFronts(minions: readonly Minion[], recorderTeam: TeamId): Record<WaveLane, LaneFront> {
  const other: TeamId = recorderTeam === 100 ? 200 : 100
  const out = Object.fromEntries(WAVE_LANES.map((l) => [l, { ally: null, enemy: null, nAlly: 0, nEnemy: 0 }])) as Record<WaveLane, LaneFront>
  for (const m of minions) {
    if (!m.lane) continue
    const f = out[m.lane]
    if (m.team === 'ally') { const d = medianLineDepth(m.pos, m.lane, recorderTeam); f.nAlly++; f.ally = f.ally == null ? d : Math.max(f.ally, d) }
    else { const d = medianLineDepth(m.pos, m.lane, other); f.nEnemy++; f.enemy = f.enemy == null ? d : Math.max(f.enemy, d) }
  }
  return out
}
