/**
 * Reading champion positions from the minimap of a recorded game (02/12, docs/moteur/RAPPORT_02-12_precision_positions.md
 * § 5 and § 8). PURE: works on raw RGB frames handed over by the reader (minimapReader.ts, ffmpeg at 1 frame per second);
 * no file, no process, no network here.
 *
 * Steps for one video:
 *  1. locate the minimap: the large static square in a bottom corner of the screen (the game view pans, the minimap
 *     does not), on a minute of frames normalised to 1080 lines;
 *  2. background: the per-pixel median of frames; what differs from it (icons, minions, pings, fog) gives candidates;
 *  3. identity: zero-normalised cross-correlation of the game's 10 champion icons (Data Dragon square art, inner disk,
 *     the coloured ring left out so the colourblind palette does not matter) at the candidates; one place per champion;
 *  4. alignment: the offset video → game time and the pixel → map transform are fitted together on the timeline's
 *     minute snapshots (exact positions): the offset that leaves the smallest residual wins.
 * Positions come out per game second and champion, with their correlation score.
 */

export interface Rgb { w: number; h: number; data: Uint8Array }
export interface Point { x: number; y: number }

export const MINIMAP_SPEC = {
  /** v2 (03/12): the offset is searched on a wide range too (custom games: the first guess is minutes off). */
  version: 2,
  /** Frames are normalised to this many lines before cropping (the HUD scales with the height). */
  normHeight: 1080,
  /** The corner square searched for the minimap (1080p pixels). */
  cornerSize: 640,
  /** A pixel changes between two frames when its summed channel difference exceeds this. */
  changeDiff: 15,
  /** Static pixel: it changed in under this share (%) of the frame pairs (frames 6 s apart over 6 minutes: an open shop
   *  or a death screen covers the game view for part of them only). */
  staticDiff: 50,
  /** Smallest / largest minimap side accepted (1080p pixels). */
  minSize: 150,
  maxSize: 560,
  /** Icon radius as a share of the minimap side, searched in this range. */
  iconRadiusShare: [0.03, 0.045] as const,
  /** Foreground: summed absolute difference to the background above this. */
  foregroundDiff: 70,
  /** A candidate centre needs this share of foreground pixels in its box. */
  candidateShare: 0.3,
  /** Correlation accepted as a detection. */
  minScore: 0.62,
  /** Offset search around the first guess (seconds). */
  offsetSearchSec: 40,
  /**
   * 03/12 (RAPPORT_03-12_minimap_contexte.md § 1): offsets also tried on this range (video second at which the game clock
   * reads 0:00). A custom game read by the League client has `gameStartTimestamp` = the game's creation, before the
   * loading screen: on the 01/12 recordings the guess was −9 s and the real offset +114 s. The fit on the minute
   * snapshots decides (01/12: +97, +114 and +211 s found at 398, 181 and 272 units; the wrong offsets stay above 750).
   */
  offsetRangeSec: [-60, 600] as const,
} as const

// ── 1. Locating the minimap ────────────────────────────────────────────────────────────────────────────────────────

/** Per pixel, the share (%) of consecutive frame pairs in which it changed (summed channel difference > changeDiff). */
export function changeMap(frames: Rgb[], diff: number = MINIMAP_SPEC.changeDiff): Float32Array {
  const { w, h } = frames[0]
  const out = new Float32Array(w * h)
  if (frames.length < 2) return out
  for (let f = 1; f < frames.length; f++) {
    const a = frames[f - 1].data, b = frames[f].data
    for (let i = 0, j = 0; i < w * h; i++, j += 3) if (Math.abs(a[j] - b[j]) + Math.abs(a[j + 1] - b[j + 1]) + Math.abs(a[j + 2] - b[j + 2]) > diff) out[i]++
  }
  for (let i = 0; i < out.length; i++) out[i] = (100 * out[i]) / (frames.length - 1)
  return out
}

/**
 * The minimap square in a corner crop (`corner`: which corner of the crop is the screen's corner): the size whose square
 * is the most static while the strip just outside it (towards the game view) is not. Null when nothing stands out.
 */
export function locateSquare(change: Float32Array, w: number, h: number, corner: 'right' | 'left', spec = MINIMAP_SPEC): { x: number; y: number; size: number; score: number } | null {
  // Integral image of the static mask.
  const I = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) { row += change[y * w + x] < spec.staticDiff ? 1 : 0; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row }
  }
  const share = (x0: number, y0: number, x1: number, y1: number): number => {
    x0 = Math.max(0, Math.min(w, x0)); x1 = Math.max(0, Math.min(w, x1)); y0 = Math.max(0, Math.min(h, y0)); y1 = Math.max(0, Math.min(h, y1))
    const a = (x1 - x0) * (y1 - y0)
    if (a <= 0) return 0
    return (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / a
  }
  let best: { x: number; y: number; size: number; score: number } | null = null
  for (let s = spec.minSize; s <= Math.min(spec.maxSize, w, h); s += 2) {
    const y = h - s
    const x = corner === 'right' ? w - s : 0
    const inside = share(x, y, x + s, h)
    // The strip beside the square, on the game-view side, upper 60 % (buttons sit low beside the minimap).
    const sx0 = corner === 'right' ? x - 14 : x + s + 2, sx1 = corner === 'right' ? x - 2 : x + s + 14
    const beside = share(sx0, y, sx1, y + Math.round(s * 0.6))
    const score = inside - beside
    if (inside >= 0.6 && (!best || score > best.score)) best = { x, y, size: s, score }
  }
  return best && best.score > 0.3 ? best : null
}

// ── 2. Background and candidates ───────────────────────────────────────────────────────────────────────────────

/** Per-pixel, per-channel median of frames (the map without what moves on it). */
export function medianFrame(frames: Rgb[]): Rgb {
  const { w, h } = frames[0]
  const out = new Uint8Array(w * h * 3)
  const n = frames.length
  const v = new Uint8Array(n)
  for (let i = 0; i < w * h * 3; i++) {
    for (let f = 0; f < n; f++) v[f] = frames[f].data[i]
    v.sort()
    out[i] = v[n >> 1]
  }
  return { w, h, data: out }
}

/** Candidate icon centres: grid points (every `step`) whose (2r × 2r) box holds enough foreground. */
export function candidatesOf(frame: Rgb, bg: Rgb, r: number, step = 3, spec: { foregroundDiff: number; candidateShare: number } = MINIMAP_SPEC): Point[] {
  const { w, h } = frame
  const I = new Int32Array((w + 1) * (h + 1))
  const a = frame.data, b = bg.data
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      const j = (y * w + x) * 3
      row += Math.abs(a[j] - b[j]) + Math.abs(a[j + 1] - b[j + 1]) + Math.abs(a[j + 2] - b[j + 2]) > spec.foregroundDiff ? 1 : 0
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row
    }
  }
  const out: Point[] = []
  const k = Math.max(2, Math.round(r * 0.8))
  for (let y = r; y < h - r; y += step) for (let x = r; x < w - r; x += step) {
    const x0 = x - k, x1 = x + k, y0 = y - k, y1 = y + k
    const s = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]
    if (s >= spec.candidateShare * (2 * k) * (2 * k)) out.push({ x, y })
  }
  return out
}

// ── 3. Identity: the champion icons ────────────────────────────────────────────────────────────────────────────

export interface IconTemplate { pid: number; r: number; dx: Int16Array; dy: Int16Array; v: Float32Array; n: number; norm: number }

/**
 * Template of a champion from its square icon already scaled to 2r × 2r: the inner disk (radius r − 2, the ring left
 * out), centred values.
 */
export function makeTemplate(pid: number, icon: Rgb, r: number): IconTemplate {
  const D = icon.w
  const dx: number[] = [], dy: number[] = [], vals: number[] = []
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
    const ox = x - D / 2 + 0.5, oy = y - D / 2 + 0.5
    if (ox * ox + oy * oy > (r - 2) * (r - 2)) continue
    const i = (y * D + x) * 3
    dx.push(Math.round(ox - 0.5)); dy.push(Math.round(oy - 0.5)); vals.push(icon.data[i], icon.data[i + 1], icon.data[i + 2])
  }
  const n = vals.length
  const mean = vals.reduce((s, x) => s + x, 0) / Math.max(1, n)
  const v = new Float32Array(vals.map((x) => x - mean))
  let norm = 0
  for (const x of v) norm += x * x
  return { pid, r, dx: Int16Array.from(dx), dy: Int16Array.from(dy), v, n, norm: Math.sqrt(norm) }
}

/** Zero-normalised cross-correlation of a template centred at (cx, cy); −1 when it does not fit in the frame. */
export function zncc(frame: Rgb, t: IconTemplate, cx: number, cy: number): number {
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

export interface Detection { pid: number; x: number; y: number; score: number }

/**
 * One place per champion in a frame: the best correlation over the candidates (coarse), refined ±2 px; two champions
 * never share a place (closer than 0.8 r: the better score keeps it, the other takes its next peak).
 */
export function detectFrame(frame: Rgb, cands: Point[], templates: IconTemplate[], spec: { minScore: number } = MINIMAP_SPEC): Detection[] {
  if (!templates.length) return []
  const r = templates[0].r
  const peaks = new Map<number, Detection[]>()
  for (const t of templates) {
    const scored = cands.map((p) => ({ pid: t.pid, x: p.x, y: p.y, score: zncc(frame, t, p.x, p.y) })).filter((d) => d.score >= spec.minScore - 0.1)
    scored.sort((a, b) => b.score - a.score)
    const top: Detection[] = []
    for (const d of scored) {
      if (top.some((x) => (x.x - d.x) ** 2 + (x.y - d.y) ** 2 < r * r)) continue
      // refine
      let best = d
      for (let yy = d.y - 2; yy <= d.y + 2; yy++) for (let xx = d.x - 2; xx <= d.x + 2; xx++) {
        const s = zncc(frame, t, xx, yy)
        if (s > best.score) best = { pid: t.pid, x: xx, y: yy, score: s }
      }
      top.push(best)
      if (top.length >= 3) break
    }
    peaks.set(t.pid, top)
  }
  // Greedy assignment, best scores first.
  const all = [...peaks.values()].flat().sort((a, b) => b.score - a.score)
  const taken: Detection[] = []
  const done = new Set<number>()
  for (const d of all) {
    if (done.has(d.pid) || d.score < spec.minScore) continue
    if (taken.some((x) => (x.x - d.x) ** 2 + (x.y - d.y) ** 2 < (0.8 * r) ** 2)) continue
    taken.push(d); done.add(d.pid)
  }
  return taken
}

// ── 4. Alignment on the timeline snapshots ────────────────────────────────────────────────────────────────────────

/** Pixel → map: x = ax · px + bx, y = ay · py + by (y of the map grows upward: ay < 0). */
export interface PixelMap { ax: number; bx: number; ay: number; by: number }
export const applyMap = (m: PixelMap, px: number, py: number): Point => ({ x: m.ax * px + m.bx, y: m.ay * py + m.by })

/** First guess of the map from the minimap square: the Rift's bounds (−120 … 14 870 / 14 980) spread over it. */
export function initialMap(size: number, margin = 0.03): PixelMap {
  const m = size * margin, s = size - 2 * m
  const ax = (14870 + 120) / s, ay = -(14980 + 120) / s
  return { ax, bx: -120 - ax * m, ay, by: 14980 - ay * m }
}

/** Least squares of x = a·p + b on pairs, trimmed (the worst `trim` share dropped once). */
function fitAxis(pairs: Array<[number, number]>, trim = 0.2): { a: number; b: number } | null {
  const solve = (ps: Array<[number, number]>) => {
    const n = ps.length
    if (n < 4) return null
    let sp = 0, sq = 0, spp = 0, spq = 0
    for (const [p, q] of ps) { sp += p; sq += q; spp += p * p; spq += p * q }
    const d = n * spp - sp * sp
    if (Math.abs(d) < 1e-9) return null
    const a = (n * spq - sp * sq) / d
    return { a, b: (sq - a * sp) / n }
  }
  const first = solve(pairs)
  if (!first) return null
  const res = pairs.map(([p, q]) => Math.abs(first.a * p + first.b - q)).sort((x, y) => x - y)
  const cut = res[Math.floor((1 - trim) * (res.length - 1))]
  return solve(pairs.filter(([p, q]) => Math.abs(first.a * p + first.b - q) <= cut)) ?? first
}

export interface Snapshot { gameSec: number; pid: number; pos: Point }
export interface Alignment { offsetSec: number; map: PixelMap; medianErr: number; pairs: number }

/**
 * Offset (video second = game second + offset) and pixel map fitted on the snapshots: for each offset around the
 * guess, the detections of the matching video seconds are paired with the snapshots, the map is fitted, and the
 * median residual (map units) is kept; the smallest wins.
 */
export function align(detections: Map<number, Detection[]>, snaps: Snapshot[], guessSec: number, size: number, spec: { offsetSearchSec: number; offsetRangeSec: readonly [number, number] } = MINIMAP_SPEC): Alignment | null {
  let best: Alignment | null = null
  const tried = new Set<number>()
  const tryAt = (off: number) => {
    if (tried.has(off)) return
    tried.add(off)
    const a = fitAt(detections, snaps, off, size)
    if (a && (!best || a.medianErr < best.medianErr)) best = a
  }
  for (let off = Math.round(guessSec - spec.offsetSearchSec); off <= Math.round(guessSec + spec.offsetSearchSec); off++) tryAt(off)
  // 03/12: the whole plausible range too, second by second (a fit is a few hundred additions: no video is read again).
  for (let off = spec.offsetRangeSec[0]; off <= spec.offsetRangeSec[1]; off++) tryAt(off)
  return best
}

export function fitAt(detections: Map<number, Detection[]>, snaps: Snapshot[], off: number, size: number): Alignment | null {
  const px: Array<[number, number]> = [], py: Array<[number, number]> = []
  const pairs: Array<{ d: Detection; s: Snapshot }> = []
  for (const s of snaps) {
    const d = detections.get(Math.round(s.gameSec + off))?.find((x) => x.pid === s.pid)
    if (!d) continue
    pairs.push({ d, s }); px.push([d.x, s.pos.x]); py.push([d.y, s.pos.y])
  }
  if (pairs.length < 8) return null
  const init = initialMap(size)
  const fx = fitAxis(px), fy = fitAxis(py)
  // A fit far from the minimap's own scale is a coincidence of a wrong offset.
  const map: PixelMap = fx && fy && Math.abs(fx.a / init.ax - 1) < 0.15 && Math.abs(fy.a / init.ay - 1) < 0.15 ? { ax: fx.a, bx: fx.b, ay: fy.a, by: fy.b } : init
  const errs = pairs.map(({ d, s }) => { const p = applyMap(map, d.x, d.y); return Math.hypot(p.x - s.pos.x, p.y - s.pos.y) }).sort((a, b) => a - b)
  return { offsetSec: off, map, medianErr: errs[errs.length >> 1], pairs: pairs.length }
}

// ── Output ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Positions read from the minimap of one game: per participant, [game second, x, y, score × 100]. */
export interface MinimapTrack {
  v: number
  matchId: string
  offsetSec: number
  /** Median distance to the timeline snapshots after alignment (map units): the reading's own check. */
  medianErr: number
  /** Map units per minimap pixel (the resolution of a reading). */
  unitsPerPx: number
  points: Record<number, Array<[number, number, number, number]>>
}

export const CLEAN_SPEC = {
  /** Two readings of a champion belong to the same chain within this many seconds when the move is walkable. */
  chainGapSec: 3,
  /** Walkable: at most this speed (units per second) plus the slack, between two readings. */
  speed: 650,
  slack: 500,
  /** A chain is kept when one of its readings correlates at least this well (isolated look-alikes do not). */
  chainMinScore: 0.8,
} as const

/**
 * Readings of one champion grouped in chains (consecutive, walkable between them); a chain whose best score stays under
 * `chainMinScore` is a look-alike (a structure, a stacked icon) and is dropped. Recalls and teleports start a new chain,
 * which stands on its own score.
 */
export function cleanReadings(list: Array<[number, number, number, number]>, spec = CLEAN_SPEC): Array<[number, number, number, number]> {
  const sorted = [...list].sort((a, b) => a[0] - b[0])
  const chains: Array<Array<[number, number, number, number]>> = []
  for (const p of sorted) {
    // Join the most recent chain this reading is walkable from.
    let joined = false
    for (let c = chains.length - 1; c >= 0 && c >= chains.length - 4; c--) {
      const last = chains[c][chains[c].length - 1]
      const dt = p[0] - last[0]
      if (dt <= 0 || dt > spec.chainGapSec) continue
      if (Math.hypot(p[1] - last[1], p[2] - last[2]) <= spec.speed * dt + spec.slack) { chains[c].push(p); joined = true; break }
    }
    if (!joined) chains.push([p])
  }
  return chains.filter((c) => Math.max(...c.map((p) => p[3])) >= spec.chainMinScore * 100).flat().sort((a, b) => a[0] - b[0])
}

export function toTrack(matchId: string, detections: Map<number, Detection[]>, a: Alignment, clean = true): MinimapTrack {
  const points: MinimapTrack['points'] = {}
  for (const [videoSec, ds] of detections) for (const d of ds) {
    const p = applyMap(a.map, d.x, d.y)
    const t = videoSec - a.offsetSec
    if (t < 0) continue
    ;(points[d.pid] ??= []).push([t, Math.round(p.x), Math.round(p.y), Math.round(d.score * 100)])
  }
  for (const k of Object.keys(points)) points[Number(k)] = clean ? cleanReadings(points[Number(k)]) : points[Number(k)].sort((x, y) => x[0] - y[0])
  return { v: MINIMAP_SPEC.version, matchId, offsetSec: a.offsetSec, medianErr: Math.round(a.medianErr), unitsPerPx: Math.round(Math.abs(a.map.ax)), points }
}
