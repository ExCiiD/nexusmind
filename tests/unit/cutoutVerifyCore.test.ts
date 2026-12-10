import { beforeAll, describe, expect, it } from 'vitest'
import {
  bestMatch, bestMatchPartial, crop, judgeSubject, locateCentered, looksLikeGroup, mirror, silhouetteAreas, locateCutout, locateLoading, locateTile, resize, type Box, type Gray,
} from '../../src/lib/cutoutVerifyCore'

/** A deterministic textured "splash" with two figures: A on the left, B on the right. */
function scene(w = 1215, h = 717): Gray {
  const data = new Float32Array(w * h)
  let seed = 7
  const rnd = (): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  // Smooth random background: sum of a few waves plus low noise.
  const waves = Array.from({ length: 12 }, () => ({ fx: rnd() * 0.05, fy: rnd() * 0.05, p: rnd() * 6, a: 20 + rnd() * 30 }))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 100
      for (const q of waves) v += q.a * Math.sin(q.fx * x + q.fy * y + q.p)
      data[y * w + x] = v
    }
  }
  return { data, w, h }
}

/** Opaque ellipse "figure" mask, cut-out style, inside a window. */
function figureAlpha(win: Box, cx: number, cy: number, rx: number, ry: number): Uint8Array {
  const a = new Uint8Array(win.w * win.h)
  for (let y = 0; y < win.h; y++) {
    for (let x = 0; x < win.w; x++) {
      const dx = (win.x + x - cx) / rx
      const dy = (win.y + y - cy) / ry
      if (dx * dx + dy * dy <= 1) a[y * win.w + x] = 255
    }
  }
  return a
}

describe('cutoutVerifyCore', () => {
  const S = scene()
  // Champion A at x≈300, B at x≈900. Riot's crops: loading art around A (scale 0.9), tile on A's face (scale 0.6).
  const loadingBox: Box = { x: 160, y: 40, w: Math.round(308 * 0.9), h: Math.round(560 * 0.9) }
  const loading = resize(crop(S, loadingBox), 308, 560)
  const tileBox: Box = { x: 190, y: 80, w: 228, h: 228 }
  const tile = resize(crop(S, tileBox), 380, 380)
  let l: ReturnType<typeof locateLoading>
  let t: ReturnType<typeof locateTile>
  beforeAll(() => {
    l = locateLoading(S, loading)
    t = locateTile(S, tile)
  }, 60_000)

  it('finds a template at its place', () => {
    const tpl = crop(S, { x: 400, y: 200, w: 60, h: 80 })
    expect(bestMatch(S, tpl, undefined, { x0: 380, y0: 180, x1: 420, y1: 220 })).toMatchObject({ x: 400, y: 200 })
    const partial = bestMatchPartial(S, crop(S, { x: 0, y: 100, w: 60, h: 80 }), 0.6, { x0: -20, y0: 90, x1: 10, y1: 110 })
    expect(partial).toMatchObject({ x: 0, y: 100 })
  }, 30_000)

  it('locates the loading art and the tile in the splash', () => {
    expect(l.score).toBeGreaterThan(0.9)
    expect(Math.abs(l.box.x - loadingBox.x)).toBeLessThan(12)
    expect(Math.abs(l.box.w - loadingBox.w)).toBeLessThan(15)
    expect(t.score).toBeGreaterThan(0.9)
    expect(Math.abs(t.box.x - tileBox.x)).toBeLessThan(12)
  })

  function cutoutAt(win: Box, cx: number): { at: { x: number; y: number; score: number }; alpha: Uint8Array } {
    const alpha = figureAlpha(win, cx, 360, 130, 330)
    const at = locateCutout(S, crop(S, win), alpha)
    return { at, alpha }
  }

  it('passes a cut-out of the framed champion, refuses one of the other figure', () => {
    const winA: Box = { x: 30, y: 0, w: 538, h: 717 }
    const a = cutoutAt(winA, 300)
    expect(a.at).toMatchObject({ x: 30, y: 0 })
    expect(judgeSubject(l, t, a.at, a.alpha, winA.w, winA.h).verdict).toBe('ok')

    const winB: Box = { x: 640, y: 0, w: 538, h: 717 }
    const b = cutoutAt(winB, 900)
    expect(judgeSubject(l, t, b.at, b.alpha, winB.w, winB.h).verdict).toBe('wrong')
  }, 30_000)

  it('refuses a cut-out mostly on the other figure that only grazes the champion (the Braum_24 case)', () => {
    const win: Box = { x: 280, y: 0, w: 538, h: 717 }
    const alpha = figureAlpha(win, 560, 360, 250, 330) // body centred at 560, its edge over A's face
    const at = locateCutout(S, crop(S, win), alpha)
    expect(judgeSubject(l, t, at, alpha, win.w, win.h).verdict).toBe('wrong')
  }, 30_000)

  it('finds a mirrored centered splash (Riot sometimes flips it)', () => {
    const box: Box = { x: 300, y: 0, w: 640, h: 360 }
    const centered = mirror(resize(crop(S, box), 1280, 720))
    const r = locateCentered(S, centered)
    expect(r.mirrored).toBe(true)
    expect(r.score).toBeGreaterThan(0.9)
    expect(Math.abs(r.box.x - box.x)).toBeLessThan(16)
  }, 60_000)

  it('counts separate silhouettes: two characters apart look like a group, one does not', () => {
    const w = 200
    const h = 200
    const one = new Uint8Array(w * h)
    const two = new Uint8Array(w * h)
    for (let y = 20; y < 180; y++) {
      for (let x = 30; x < 80; x++) { one[y * w + x] = 255; two[y * w + x] = 255 }
      for (let x = 120; x < 170; x++) two[y * w + x] = 255
    }
    expect(silhouetteAreas(one, w, h)).toHaveLength(1)
    expect(looksLikeGroup(silhouetteAreas(one, w, h))).toBe(false)
    expect(looksLikeGroup(silhouetteAreas(two, w, h))).toBe(true)
    // A small detached piece (a weapon tip) is not a group.
    const tip = Uint8Array.from(one)
    for (let y = 20; y < 30; y++) for (let x = 150; x < 156; x++) tip[y * w + x] = 255
    expect(looksLikeGroup(silhouetteAreas(tip, w, h))).toBe(false)
  })

  it('gives no verdict without a reference, and refuses a cut-out from another splash', () => {
    const win: Box = { x: 30, y: 0, w: 538, h: 717 }
    const a = cutoutAt(win, 300)
    expect(judgeSubject(null, null, a.at, a.alpha, win.w, win.h).verdict).toBe('unproven')
    const weak = { box: loadingBox, score: 0.6 }
    expect(judgeSubject(weak, null, a.at, a.alpha, win.w, win.h).verdict).toBe('unproven')
    expect(judgeSubject(weak, null, { ...a.at, score: 0.5 }, a.alpha, win.w, win.h).verdict).toBe('wrong')
  }, 30_000)
})
