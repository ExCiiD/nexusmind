import { describe, expect, it } from 'vitest'
import {
  align, applyMap, candidatesOf, changeMap, cleanReadings, detectFrame, initialMap, locateSquare, makeTemplate, medianFrame, toTrack,
  type Detection, type Rgb, type Snapshot,
} from '../../electron/main/minimap/minimapCore'
import { buildAnchors, estimateFromAnchors, setMinimapPoints, minimapPointsOf, POSITION_SPEC } from '../../src/lib/microReview/positionTrack'

/** A deterministic pseudo-random generator (the tests never depend on Math.random). */
function rng(seed: number) { let s = seed; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff } }

const blank = (w: number, h: number, fill: (x: number, y: number) => [number, number, number]): Rgb => {
  const data = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = fill(x, y); const i = (y * w + x) * 3; data[i] = r; data[i + 1] = g; data[i + 2] = b }
  return { w, h, data }
}
/** A champion icon: a 2r × 2r patch with its own pattern. */
const icon = (r: number, seed: number): Rgb => { const rand = rng(seed); return blank(2 * r, 2 * r, () => [Math.floor(rand() * 255), Math.floor(rand() * 255), Math.floor(rand() * 255)]) }
const paste = (frame: Rgb, ic: Rgb, cx: number, cy: number) => {
  const r = ic.w / 2
  for (let y = 0; y < ic.h; y++) for (let x = 0; x < ic.w; x++) {
    const dx = x - r + 0.5, dy = y - r + 0.5
    if (dx * dx + dy * dy > r * r) continue
    const fx = cx - r + x, fy = cy - r + y
    const i = (fy * frame.w + fx) * 3, j = (y * ic.w + x) * 3
    frame.data[i] = ic.data[j]; frame.data[i + 1] = ic.data[j + 1]; frame.data[i + 2] = ic.data[j + 2]
  }
}

describe('minimap reader core (02/12)', () => {
  it('locates the static square in the corner while the game view changes', () => {
    const C = 400, size = 220
    const frames = Array.from({ length: 12 }, (_, f) => { const rand = rng(f + 1); return blank(C, C, (x, y) => (x >= C - size && y >= C - size ? [40, 60, 40] : [Math.floor(rand() * 255), 100, 100])) })
    const sq = locateSquare(changeMap(frames), C, C, 'right', { staticDiff: 6, minSize: 150, maxSize: 380 } as any)
    expect(sq).not.toBeNull()
    expect(Math.abs(sq!.size - size)).toBeLessThanOrEqual(4)
    expect(sq!.x).toBe(C - sq!.size)
  })
  it('finds each champion icon at its place, two never on the same spot, look-alikes refused', () => {
    const W = 200, r = 8
    const bg = blank(W, W, (x, y) => [60 + ((x * 7 + y * 3) % 40), 80, 50])
    const icons = [icon(r, 11), icon(r, 22), icon(r, 33)]
    const frame: Rgb = { w: W, h: W, data: Uint8Array.from(bg.data) }
    paste(frame, icons[0], 50, 60); paste(frame, icons[1], 140, 120)
    const ts = icons.map((ic, i) => makeTemplate(i + 1, ic, r))
    const ds = detectFrame(frame, candidatesOf(frame, bg, r, 2), ts)
    const at = (pid: number) => ds.find((d) => d.pid === pid)
    expect(at(1)).toMatchObject({ x: expect.any(Number) })
    expect(Math.hypot(at(1)!.x - 50, at(1)!.y - 60)).toBeLessThanOrEqual(1)
    expect(Math.hypot(at(2)!.x - 140, at(2)!.y - 120)).toBeLessThanOrEqual(1)
    expect(at(3)).toBeUndefined() // not on the map: never placed on another champion's icon
    expect(medianFrame([bg, frame, bg]).data).toEqual(bg.data)
  })
  it('alignment: the offset and the pixel map are fitted on the snapshots', () => {
    const size = 300
    const truth = initialMap(size, 0.04)
    // Detections at video seconds = game seconds + 47, from the true map.
    const snaps: Snapshot[] = []
    const det = new Map<number, Detection[]>()
    const rand = rng(5)
    for (let m = 1; m <= 20; m++) for (let pid = 1; pid <= 5; pid++) {
      const px = 20 + rand() * 260, py = 20 + rand() * 260
      const pos = applyMap(truth, px, py)
      snaps.push({ gameSec: m * 60, pid, pos })
      const list = det.get(m * 60 + 47) ?? []
      list.push({ pid, x: px, y: py, score: 0.9 })
      det.set(m * 60 + 47, list)
    }
    const a = align(det, snaps, 40, size)!
    expect(a.offsetSec).toBe(47)
    expect(a.medianErr).toBeLessThan(5)
    const track = toTrack('M1', det, a)
    expect(track.points[1][0][0]).toBe(60)
  })
  it('a custom game: the first guess is minutes off (−9 s for a real +114 s, 01/12), the wide range still finds it', () => {
    const size = 332
    const truth = initialMap(size, 0.04)
    const snaps: Snapshot[] = []
    const det = new Map<number, Detection[]>()
    const rand = rng(9)
    for (let m = 1; m <= 25; m++) for (let pid = 1; pid <= 10; pid++) {
      const px = 20 + rand() * 290, py = 20 + rand() * 290
      snaps.push({ gameSec: m * 60, pid, pos: applyMap(truth, px, py) })
      const list = det.get(m * 60 + 114) ?? []
      list.push({ pid, x: px, y: py, score: 0.9 })
      det.set(m * 60 + 114, list)
    }
    const a = align(det, snaps, -9, size)!
    expect(a.offsetSec).toBe(114)
    expect(a.medianErr).toBeLessThan(5)
    // Without the wide range (the reader before 03/12) the right offset is never tried.
    expect(align(det, snaps, -9, size, { offsetSearchSec: 40, offsetRangeSec: [0, -1] })?.offsetSec ?? null).not.toBe(114)
  })
  it('cleaning: an isolated look-alike is dropped, a walkable chain with a sure reading is kept', () => {
    const kept = cleanReadings([[10, 1000, 1000, 90], [11, 1300, 1100, 70], [12, 1600, 1200, 72], [11, 9000, 9000, 70], [30, 5000, 5000, 68], [31, 5100, 5000, 69]])
    expect(kept.map((p) => p[0])).toEqual([10, 11, 12])
  })
})

describe('minimap readings as anchors of the position estimate (02/12)', () => {
  it('a reading between two snapshots places the champion within its radius', () => {
    const frames = [0, 1, 2].map((m) => ({ participantFrames: { 1: { participantId: 1, position: { x: 1000 + m * 6000, y: 1000 } } } }))
    const ts = (i: number) => i * 60_000
    const without = buildAnchors(frames, ts, [], new Map(), () => 100)
    const withMm = buildAnchors(frames, ts, [], new Map(), () => 100, { minimap: { 1: [90, 2500, 6000, 93] } })
    const e0 = estimateFromAnchors(without.get(1), 90_000, 0, Infinity)!
    const e1 = estimateFromAnchors(withMm.get(1), 90_000, 0, Infinity)!
    expect(e1.radius).toBeLessThan(e0.radius)
    expect(e1.radius).toBeLessThan(600) // « précis » (spot level), against several thousand without the reading
    expect(e1.radius).toBeLessThanOrEqual(POSITION_SPEC.spotRadius)
    expect(Math.hypot(e1.pos.x - 2500, e1.pos.y - 6000)).toBeLessThan(e1.radius)
  })
  it('the registry holds a game\'s readings for the ledgers', () => {
    setMinimapPoints('EUW1_1', { 1: [10, 1, 2, 90] })
    expect(minimapPointsOf('EUW1_1')).not.toBeNull()
    setMinimapPoints('EUW1_1', null)
    expect(minimapPointsOf('EUW1_1')).toBeNull()
  })
})
