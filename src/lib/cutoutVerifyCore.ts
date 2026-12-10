/**
 * Proof that a champion cut-out shows the champion of its key (05/12/2026).
 *
 * The cut-out pack (scripts/cutout-pack.ts) cuts the most salient figure out of a skin's Data Dragon splash. On a
 * group splash (Braum_24 "Sugar Rush" shares its scene with Evelynn and Ziggs) that figure can be another champion.
 * Data Dragon's loading-screen art of the same skin is Riot's own portrait crop of the art, framed on the right
 * champion. So:
 *   1. find where the loading art sits in the splash (multi-scale normalised cross-correlation);
 *   2. find where the cut-out sits in the splash (it is a native-resolution crop of it);
 *   3. the cut-out is right when its body, and above all its head, lies within the loading art's columns.
 * A loading art that cannot be found in the splash (old skins drawn twice) gives no proof: "unproven", never "ok".
 *
 * Pure functions on grey-level bitmaps; the scripts (cutout-verify, cutout-fix, cutout-pack) do the decoding.
 */

export interface Gray { data: Float32Array; w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }

/** Grey levels (0–255) of an RGB or RGBA bitmap. */
export function toGray(px: ArrayLike<number>, w: number, h: number, channels: number): Gray {
  const data = new Float32Array(w * h)
  for (let i = 0, j = 0; i < w * h; i++, j += channels) data[i] = 0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]
  return { data, w, h }
}

/** Box-filter downscale by an integer factor. */
export function shrink(g: Gray, f: number): Gray {
  const w = Math.floor(g.w / f)
  const h = Math.floor(g.h / f)
  const data = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let yy = 0; yy < f; yy++) for (let xx = 0; xx < f; xx++) s += g.data[(y * f + yy) * g.w + x * f + xx]
      data[y * w + x] = s / (f * f)
    }
  }
  return { data, w, h }
}

/** Bilinear resize to an exact size. */
export function resize(g: Gray, w: number, h: number): Gray {
  const data = new Float32Array(w * h)
  const sx = g.w / w
  const sy = g.h / h
  for (let y = 0; y < h; y++) {
    const fy = Math.min(Math.max((y + 0.5) * sy - 0.5, 0), g.h - 1)
    const y0 = Math.floor(fy)
    const y1 = Math.min(y0 + 1, g.h - 1)
    const ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(Math.max((x + 0.5) * sx - 0.5, 0), g.w - 1)
      const x0 = Math.floor(fx)
      const x1 = Math.min(x0 + 1, g.w - 1)
      const tx = fx - x0
      const a = g.data[y0 * g.w + x0] * (1 - tx) + g.data[y0 * g.w + x1] * tx
      const b = g.data[y1 * g.w + x0] * (1 - tx) + g.data[y1 * g.w + x1] * tx
      data[y * w + x] = a * (1 - ty) + b * ty
    }
  }
  return { data, w, h }
}

export function crop(g: Gray, b: Box): Gray {
  const data = new Float32Array(b.w * b.h)
  for (let y = 0; y < b.h; y++) data.set(g.data.subarray((b.y + y) * g.w + b.x, (b.y + y) * g.w + b.x + b.w), y * b.w)
  return { data, w: b.w, h: b.h }
}

/**
 * Normalised cross-correlation of `tpl` (optionally weighted by `mask`, 0–1) at every position of `img` within
 * `area` (top-left positions, inclusive). Returns the best position and score (−1…1).
 */
export function bestMatch(
  img: Gray, tpl: Gray, mask?: Float32Array,
  area: { x0: number; y0: number; x1: number; y1: number } = { x0: 0, y0: 0, x1: img.w - tpl.w, y1: img.h - tpl.h },
): { x: number; y: number; score: number } {
  const n = tpl.w * tpl.h
  const wgt = mask ?? new Float32Array(n).fill(1)
  let sw = 0
  let st = 0
  for (let i = 0; i < n; i++) { sw += wgt[i]; st += wgt[i] * tpl.data[i] }
  const mt = st / Math.max(sw, 1e-9)
  // Weighted, centred template.
  const t = new Float32Array(n)
  let tt = 0
  for (let i = 0; i < n; i++) { t[i] = wgt[i] * (tpl.data[i] - mt); tt += t[i] * (tpl.data[i] - mt) }
  let best = { x: 0, y: 0, score: -2 }
  if (sw < 1 || tt <= 1e-6) return best
  const x0 = Math.max(0, area.x0)
  const y0 = Math.max(0, area.y0)
  const x1 = Math.min(img.w - tpl.w, area.x1)
  const y1 = Math.min(img.h - tpl.h, area.y1)
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let si = 0
      let sii = 0
      let sti = 0
      for (let v = 0; v < tpl.h; v++) {
        const row = (y + v) * img.w + x
        const trow = v * tpl.w
        for (let u = 0; u < tpl.w; u++) {
          const p = img.data[row + u]
          const k = trow + u
          const ww = wgt[k]
          si += ww * p
          sii += ww * p * p
          sti += t[k] * p
        }
      }
      const vi = sii - (si * si) / sw
      if (vi <= 1e-6) continue
      const score = sti / Math.sqrt(vi * tt)
      if (score > best.score) best = { x, y, score }
    }
  }
  return best
}

/**
 * Like bestMatch, but the template may reach past the image's edges: the correlation is taken on the overlap only,
 * which must cover at least `minOverlap` of the template. Positions are top-left, from −tpl.w·(1−minOverlap) on.
 */
export function bestMatchPartial(
  img: Gray, tpl: Gray, minOverlap = 0.6,
  area?: { x0: number; y0: number; x1: number; y1: number },
): { x: number; y: number; score: number } {
  const mx = Math.floor(tpl.w * (1 - minOverlap))
  const my = Math.floor(tpl.h * (1 - minOverlap))
  const a = area ?? { x0: -mx, y0: -my, x1: img.w - tpl.w + mx, y1: img.h - tpl.h + my }
  let best = { x: 0, y: 0, score: -2 }
  const need = minOverlap * tpl.w * tpl.h
  for (let y = Math.max(a.y0, -my); y <= Math.min(a.y1, img.h - tpl.h + my); y++) {
    const v0 = Math.max(0, -y)
    const v1 = Math.min(tpl.h, img.h - y)
    for (let x = Math.max(a.x0, -mx); x <= Math.min(a.x1, img.w - tpl.w + mx); x++) {
      const u0 = Math.max(0, -x)
      const u1 = Math.min(tpl.w, img.w - x)
      const n = (v1 - v0) * (u1 - u0)
      if (n < need) continue
      let si = 0
      let sii = 0
      let st = 0
      let stt = 0
      let sti = 0
      for (let v = v0; v < v1; v++) {
        const row = (y + v) * img.w + x
        const trow = v * tpl.w
        for (let u = u0; u < u1; u++) {
          const p = img.data[row + u]
          const t = tpl.data[trow + u]
          si += p
          sii += p * p
          st += t
          stt += t * t
          sti += t * p
        }
      }
      const vi = sii - (si * si) / n
      const vt = stt - (st * st) / n
      if (vi <= 1e-6 || vt <= 1e-6) continue
      const score = (sti - (si * st) / n) / Math.sqrt(vi * vt)
      if (score > best.score) best = { x, y, score }
    }
  }
  return best
}

/** The inner part of the loading art used for matching: its painted frame and bottom fade are left out. */
export const LOADING_INNER = { x0: 0.1, x1: 0.9, y0: 0.06, y1: 0.86 } as const
/** Splash pixels per loading-art pixel searched. Real crops sit at 0.55–1.4; smaller scales only find noise. */
export const LOADING_SCALES = { min: 0.5, max: 1.6 } as const

/**
 * Where the loading art (lw × lh) sits in the splash, in splash pixels: its full rectangle (may reach past the
 * splash), and the match score of its inner part. Coarse search at 1/8 over scales 0.3–1.7 (splash px per loading
 * px), then refined at 1/2.
 */
export function locateLoading(splash: Gray, loading: Gray): { box: Box; scale: number; score: number } {
  return locateRef(splash, loading, LOADING_INNER, LOADING_SCALES)
}

/** The skin's tile (Data Dragon img/champion/tiles: a square crop on the champion's face and shoulders). */
export const TILE_INNER = { x0: 0.08, x1: 0.92, y0: 0.08, y1: 0.92 } as const
export const TILE_SCALES = { min: 0.3, max: 1.6 } as const
export function locateTile(splash: Gray, tile: Gray): { box: Box; scale: number; score: number } {
  return locateRef(splash, tile, TILE_INNER, TILE_SCALES)
}

/**
 * The skin's "centered" splash (CommunityDragon, 1280 × 720): Riot's own re-framing of the whole art on the
 * champion of the skin. On group splashes it is the most telling reference (Braum_33: Data Dragon's splash shows
 * Sett and Braum, the centered one Braum alone), and being a large crop of the same art it is found reliably.
 */
// Its middle only: the champion is sharp there, the background is blurred (depth of field) and would not match.
export const CENTERED_INNER = { x0: 0.3, x1: 0.7, y0: 0.05, y1: 0.85 } as const
export const CENTERED_SCALES = { min: 0.3, max: 1.1 } as const
export function locateCentered(splash: Gray, centered: Gray): { box: Box; scale: number; score: number; mirrored: boolean } {
  // Riot sometimes mirrors the centered splash (Braum_33): both ways are tried, the better match wins.
  const straight = locateRef(splash, centered, CENTERED_INNER, CENTERED_SCALES)
  const flipped = locateRef(splash, mirror(centered), CENTERED_INNER, CENTERED_SCALES)
  return flipped.score > straight.score ? { ...flipped, mirrored: true } : { ...straight, mirrored: false }
}

/** The bitmap flipped left to right. */
export function mirror(g: Gray): Gray {
  const data = new Float32Array(g.w * g.h)
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) data[y * g.w + x] = g.data[y * g.w + (g.w - 1 - x)]
  return { data, w: g.w, h: g.h }
}

/** Where a reference crop of the same art (loading art, tile, centered splash) sits in the splash. */
export function locateRef(
  splash: Gray, loading: Gray, innerShare: { x0: number; x1: number; y0: number; y1: number }, scales: { min: number; max: number },
): { box: Box; scale: number; score: number } {
  const inner: Box = {
    x: Math.round(loading.w * innerShare.x0), y: Math.round(loading.h * innerShare.y0),
    w: Math.round(loading.w * (innerShare.x1 - innerShare.x0)), h: Math.round(loading.h * (innerShare.y1 - innerShare.y0)),
  }
  const tplFull = crop(loading, inner)
  const coarse = shrink(splash, 8)
  const cands: Array<{ s: number; x: number; y: number; score: number }> = []
  for (let s = scales.min; s <= scales.max; s *= 1.04) {
    const tw = Math.round((inner.w * s) / 8)
    const th = Math.round((inner.h * s) / 8)
    if (tw < 6 || th < 8 || th > coarse.h * 1.6) continue
    const m = bestMatchPartial(coarse, resize(tplFull, tw, th))
    cands.push({ s, ...m })
  }
  cands.sort((a, b) => b.score - a.score)
  const fine = shrink(splash, 2)
  let best = { s: 1, x: 0, y: 0, score: -2 }
  for (const c of cands.slice(0, 4)) {
    for (const ds of [0.97, 0.985, 1, 1.015, 1.03]) {
      const s = c.s * ds
      const tw = Math.round((inner.w * s) / 2)
      const th = Math.round((inner.h * s) / 2)
      const cx = c.x * 4
      const cy = c.y * 4
      const m = bestMatchPartial(fine, resize(tplFull, tw, th), 0.55, { x0: cx - 8, y0: cy - 8, x1: cx + 8, y1: cy + 8 })
      if (m.score > best.score) best = { s, x: m.x, y: m.y, score: m.score }
    }
  }
  const s = best.s
  return {
    scale: s,
    score: best.score,
    box: { x: Math.round(best.x * 2 - inner.x * s), y: Math.round(best.y * 2 - inner.y * s), w: Math.round(loading.w * s), h: Math.round(loading.h * s) },
  }
}

/**
 * Where a cut-out (a native-resolution crop of the splash, with its alpha) sits in the splash. Matched on its
 * opaque pixels at 1/4, then refined at full resolution.
 */
export function locateCutout(splash: Gray, cut: Gray, alpha: Uint8Array): { x: number; y: number; score: number } {
  const f = 4
  const small = shrink(cut, f)
  const am = new Float32Array(small.w * small.h)
  for (let y = 0; y < small.h; y++) {
    for (let x = 0; x < small.w; x++) {
      let ok = 1
      for (let yy = 0; yy < f && ok; yy++) for (let xx = 0; xx < f; xx++) if (alpha[(y * f + yy) * cut.w + x * f + xx] < 250) { ok = 0; break }
      am[y * small.w + x] = ok
    }
  }
  const coarse = shrink(splash, f)
  const c = bestMatch(coarse, small, am)
  const fm = new Float32Array(cut.w * cut.h)
  // Every 3rd opaque pixel is enough at full resolution.
  for (let i = 0; i < fm.length; i += 3) fm[i] = alpha[i] >= 250 ? 1 : 0
  const m = bestMatch(splash, cut, fm, { x0: c.x * f - 6, y0: c.y * f - 6, x1: c.x * f + 6, y1: c.y * f + 6 })
  return m
}

export type SubjectVerdict = 'ok' | 'wrong' | 'unproven'

/** A reference crop found in the splash. */
export interface RefMatch { box: Box; score: number }

/** How the cut-out sits against one reference. */
export interface RefCheck {
  score: number
  box: Box
  /** Share of the reference's core (the champion's face and chest) that the cut-out keeps opaque. */
  cover: number
  /** Share of the cut-out's (upper-body weighted) opaque mass within the reference's column band. */
  inside: number
  /** The cut-out's centre of mass across lies on the champion (middle of the loading art, or the tile). */
  centred: boolean
  /** The champion's face (the reference's centre) lies across the middle of the cut-out (10–90 % of its width). */
  faceIn: boolean
  /** found: the reference matched well enough to prove anything. agree: the cut-out is on it. */
  found: boolean
  agree: boolean
  /** found, and the cut-out does not keep this champion's face, or keeps it at its very edge: another figure. */
  refute: boolean
}

export interface SubjectCheck {
  verdict: SubjectVerdict
  /** Match score of the cut-out in the splash (≥ 0.85: it is a crop of this skin's splash). */
  cutoutScore: number
  cutoutBox: Box
  loading: RefCheck | null
  tile: RefCheck | null
  centered?: RefCheck | null
}

/**
 * Thresholds, set on the 19/11 review's 163 known "wrong champion" cut-outs and the Braum_24 case (05/12/2026):
 * true reference matches score 0.85–0.99, false ones under 0.75.
 */
export const SUBJECT_RULES = { minRefScore: 0.8, minCutoutScore: 0.85, minCover: 0.5, minInside: 0.6 } as const

/** Share of `core` (splash coordinates) where the cut-out is opaque; outside the cut-out counts as not kept. */
export function coverOf(alpha: Uint8Array, cw: number, ch: number, at: { x: number; y: number }, core: Box): number {
  let n = 0
  let kept = 0
  const step = 2
  for (let y = Math.round(core.y); y < core.y + core.h; y += step) {
    for (let x = Math.round(core.x); x < core.x + core.w; x += step) {
      n++
      const cx = x - at.x
      const cy = y - at.y
      if (cx >= 0 && cy >= 0 && cx < cw && cy < ch && alpha[cy * cw + cx] >= 128) kept++
    }
  }
  return n ? kept / n : 0
}

/**
 * The cut-out's opaque mass (upper body weighted, as on the card): its share between x0 and x1 in the splash, and
 * its centre of mass across (splash x).
 */
export function insideBand(alpha: Uint8Array, cw: number, ch: number, atX: number, x0: number, x1: number): { inside: number; cx: number } {
  let top = -1
  let bottom = -1
  for (let y = 0; y < ch && top < 0; y++) for (let x = 0; x < cw; x++) if (alpha[y * cw + x] >= 128) { top = y; break }
  for (let y = ch - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < cw; x++) if (alpha[y * cw + x] >= 128) { bottom = y; break }
  if (top < 0) return { inside: 0, cx: -1 }
  let all = 0
  let sx = 0
  let ins = 0
  const span = Math.max(1, bottom - top)
  for (let y = top; y <= bottom; y++) {
    const rw = 1 - 0.75 * ((y - top) / span)
    for (let x = 0; x < cw; x++) {
      if (alpha[y * cw + x] < 128) continue
      all += rw
      sx += rw * (atX + x)
      if (atX + x >= x0 && atX + x <= x1) ins += rw
    }
  }
  return all ? { inside: ins / all, cx: sx / all } : { inside: 0, cx: -1 }
}

function checkRef(
  ref: RefMatch, core: Box, band: { x0: number; x1: number }, centre: { x0: number; x1: number },
  alpha: Uint8Array, cw: number, ch: number, at: { x: number; y: number },
): RefCheck {
  const cover = coverOf(alpha, cw, ch, at, core)
  const { inside, cx } = insideBand(alpha, cw, ch, at.x, band.x0, band.x1)
  const centred = cx >= centre.x0 && cx <= centre.x1
  const fx = core.x + core.w / 2
  const faceIn = fx >= at.x + cw * 0.1 && fx <= at.x + cw * 0.9
  const found = ref.score >= SUBJECT_RULES.minRefScore
  return {
    score: +ref.score.toFixed(3), box: ref.box, cover: +cover.toFixed(3), inside: +inside.toFixed(3), centred, faceIn, found,
    agree: found && cover >= SUBJECT_RULES.minCover && faceIn && inside >= SUBJECT_RULES.minInside && centred,
    refute: found && (cover < SUBJECT_RULES.minCover || !faceIn),
  }
}

/**
 * The verdict, from where the references and the cut-out sit. `alpha` is the cut-out's alpha (cw × ch), `at` its
 * top-left in the splash.
 *   ok       the cut-out is a crop of this skin's splash, at least one reference was found, and for every reference
 *            found the cut-out keeps the champion's face and chest opaque, is centred on the champion and has most
 *            of its body in the champion's column;
 *   wrong    a reference was found and the cut-out does not keep that champion's face, or keeps it at its very
 *            edge (another figure is cut out), or the cut-out is not from this splash;
 *   unproven no reference could be found in the splash (art drawn twice), or the face is kept but the body leans
 *            away from it (a wide pose, or a second figure): only a person can say.
 */
export function judgeSubject(
  loading: RefMatch | null, tile: RefMatch | null, at: { x: number; y: number; score: number },
  alpha: Uint8Array, cw: number, ch: number, centered: RefMatch | null = null,
): SubjectCheck {
  // Centered splash (the whole art re-framed on the champion): core = 35–65 % of its width, 15–65 % of its height;
  // body within its columns; centre of mass in its middle half.
  const c = centered && checkRef(centered,
    { x: centered.box.x + centered.box.w * 0.35, y: centered.box.y + centered.box.h * 0.15, w: centered.box.w * 0.3, h: centered.box.h * 0.5 },
    { x0: centered.box.x, x1: centered.box.x + centered.box.w },
    { x0: centered.box.x + centered.box.w * 0.25, x1: centered.box.x + centered.box.w * 0.75 }, alpha, cw, ch, at)
  // Loading art (portrait of the champion): core = the middle 40 % of its width, from 12 % to 60 % of its height.
  const l = loading && checkRef(loading,
    { x: loading.box.x + loading.box.w * 0.3, y: loading.box.y + loading.box.h * 0.12, w: loading.box.w * 0.4, h: loading.box.h * 0.48 },
    { x0: loading.box.x - loading.box.w * 0.04, x1: loading.box.x + loading.box.w * 1.04 },
    { x0: loading.box.x + loading.box.w * 0.15, x1: loading.box.x + loading.box.w * 0.85 }, alpha, cw, ch, at)
  // Tile (face and shoulders): core = its middle 50 %; body within a band 0.6 tile wide either side; the centre of
  // mass on the tile itself.
  const t = tile && checkRef(tile,
    { x: tile.box.x + tile.box.w * 0.25, y: tile.box.y + tile.box.h * 0.25, w: tile.box.w * 0.5, h: tile.box.h * 0.5 },
    { x0: tile.box.x - tile.box.w * 0.6, x1: tile.box.x + tile.box.w * 1.6 },
    { x0: tile.box.x, x1: tile.box.x + tile.box.w }, alpha, cw, ch, at)
  const base = { cutoutScore: +at.score.toFixed(3), cutoutBox: { x: at.x, y: at.y, w: cw, h: ch }, loading: l, tile: t, centered: c }
  if (at.score < SUBJECT_RULES.minCutoutScore) return { verdict: 'wrong', ...base }
  // The centered splash (blurred, matched at 0.7–0.85) is only a fallback: when Riot's loading art or tile is found,
  // they decide, as they did for every cut-out reviewed before 05/12 evening.
  const sharp = [l, t].filter((r): r is RefCheck => !!r && r.found)
  const found = sharp.length ? sharp : [c].filter((r): r is RefCheck => !!r && r.found)
  if (!found.length) return { verdict: 'unproven', ...base }
  if (found.some((r) => r.refute)) return { verdict: 'wrong', ...base }
  // The face is kept, but the body leans away from the champion (wide pose, or a second figure): a person decides.
  return { verdict: found.every((r) => r.agree) ? 'ok' : 'unproven', ...base }
}

/**
 * The separate silhouettes of a cut-out (05/12/2026: some cut-outs kept a whole group of champions). Opaque pixels
 * (alpha ≥ 128) at 1/4 resolution, 8-connected; areas as shares of the cut-out, largest first. Overlapping
 * characters form one region: this catches groups standing apart, not every group (those are left to a person).
 */
export function silhouetteAreas(alpha: Uint8Array, w: number, h: number): number[] {
  const f = 4
  const sw = Math.ceil(w / f)
  const sh = Math.ceil(h / f)
  const on = new Uint8Array(sw * sh)
  for (let y = 0; y < h; y += f) for (let x = 0; x < w; x += f) if (alpha[y * w + x] >= 128) on[(y / f) * sw + x / f] = 1
  const seen = new Uint8Array(sw * sh)
  const areas: number[] = []
  const stack: number[] = []
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || seen[i]) continue
    let n = 0
    seen[i] = 1
    stack.push(i)
    while (stack.length) {
      const p = stack.pop() as number
      n++
      const px = p % sw
      const py = (p - px) / sw
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const qx = px + dx
          const qy = py + dy
          if (qx < 0 || qy < 0 || qx >= sw || qy >= sh) continue
          const q = qy * sw + qx
          if (on[q] && !seen[q]) { seen[q] = 1; stack.push(q) }
        }
      }
    }
    areas.push(n / on.length)
  }
  return areas.sort((a, b) => b - a)
}

/** Several characters standing apart: a second silhouette at least 25 % of the largest and 2 % of the cut-out. */
export function looksLikeGroup(areas: readonly number[]): boolean {
  return areas.length > 1 && areas[1] >= 0.02 && areas[1] >= areas[0] * 0.25
}
