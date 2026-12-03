import { describe, expect, it } from 'vitest'
import { WARD_NET, decodeWardNet, encodeWardNet, wardNetActs, wardNetDense, wardNetForward, cutInto, WardNetScanner } from '../../scripts/lib/wardNet'
import { initWardNet, makeGrads, seeded, wardNetBackward } from '../../scripts/lib/wardNetTrain'

describe('ward net (03/12, RAPPORT_03-12_minimap_contexte § 3.2 quater)', () => {
  const rand = seeded(7)
  const w = initWardNet(rand)
  const acts = wardNetActs()
  for (let i = 0; i < acts.x.length; i++) acts.x[i] = rand() - 0.5

  it('gives probabilities over the four classes', () => {
    const p = wardNetForward(w, acts)
    expect(p.length).toBe(WARD_NET.classes.length)
    expect([...p].reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5)
  })

  it('back-propagates the exact gradient (finite differences)', () => {
    const label = 2
    wardNetForward(w, acts)
    const gr = makeGrads(w, acts)
    wardNetBackward(w, acts, label, 1, gr)
    const loss = () => -Math.log(wardNetForward(w, acts)[label])
    const eps = 1e-3
    for (const k of ['w1', 'b1', 'w2', 'w3', 'w4', 'b4', 'w5', 'b5'] as const) {
      // The weights with the largest analytic gradient of each array (small ones drown in float32 noise).
      const idx = [...gr.g[k].keys()].sort((a, b) => Math.abs(gr.g[k][b]) - Math.abs(gr.g[k][a])).slice(0, 3)
      for (const i of idx) {
        const v = w[k][i]
        w[k][i] = v + eps; const up = loss()
        w[k][i] = v - eps; const down = loss()
        w[k][i] = v
        const num = (up - down) / (2 * eps)
        expect(Math.abs(num - gr.g[k][i])).toBeLessThan(0.05 * Math.abs(gr.g[k][i]) + 2e-3)
      }
    }
  })

  it('reads back its weights file and refuses anything else', () => {
    const bytes = encodeWardNet(w)
    const back = decodeWardNet(bytes)!
    expect(back.w3[17]).toBe(w.w3[17])
    expect(decodeWardNet(bytes.subarray(0, bytes.length - 4))).toBeNull()
    const bad = bytes.slice(); bad[0] ^= 1
    expect(decodeWardNet(bad)).toBeNull()
    const nan = bytes.slice(); new DataView(nan.buffer).setFloat32(12, Number.NaN, true)
    expect(decodeWardNet(nan)).toBeNull()
    const huge = bytes.slice(); new DataView(huge.buffer).setFloat32(16, 1e6, true)
    expect(decodeWardNet(huge)).toBeNull()
    // Read through a DataView: an odd offset inside a larger buffer still decodes.
    const shifted = new Uint8Array(bytes.length + 1); shifted.set(bytes, 1)
    expect(decodeWardNet(shifted.subarray(1))!.w1[0]).toBe(w.w1[0])
  })

  it('scans a frame densely exactly like the patch network', () => {
    const f = { w: 41, h: 37, data: new Uint8Array(41 * 37 * 3) }
    for (let i = 0; i < f.data.length; i++) f.data[i] = Math.floor(rand() * 256)
    const m = wardNetDense(f, w, { x: 3, y: 1, w: 38, h: 36 })!
    expect(m.x0).toBe(2 + 8)
    expect(m.y0).toBe(0 + 8)
    const a = wardNetActs()
    for (const [i, j] of [[0, 0], [m.nx - 1, m.ny - 1], [3, 2]]) {
      expect(cutInto(f, m.x0 + 2 * i, m.y0 + 2 * j, a.x)).toBe(true)
      const p = wardNetForward(w, a)
      for (let k = 0; k < 4; k++) expect(m.p[(j * m.nx + i) * 4 + k]).toBeCloseTo(p[k], 5)
    }
  })

  it('scans successive frames by tiles like a full scan, recomputing only what changed', () => {
    const W = 90, H = 77
    const f = { w: W, h: H, data: new Uint8Array(W * H * 3) }
    for (let i = 0; i < f.data.length; i++) f.data[i] = Math.floor(rand() * 256)
    const sc = new WardNetScanner(w, W, H, 8)
    const same = (frame: typeof f) => {
      const full = wardNetDense(frame, w)!
      expect([sc.nx, sc.ny, sc.x0, sc.y0]).toEqual([full.nx, full.ny, full.x0, full.y0])
      for (let i = 0; i < full.p.length; i++) expect(sc.p[i]).toBeCloseTo(full.p[i], 5)
    }
    sc.step(f)
    const tiles = sc.lastComputed
    same(f)
    sc.step(f)
    expect(sc.lastComputed).toBe(0)
    // A 3 × 3 spot changes: only the tiles that read it are computed again.
    const g = { ...f, data: f.data.slice() }
    for (let y = 40; y < 43; y++) for (let x = 50; x < 53; x++) g.data[(y * W + x) * 3] ^= 0x80
    sc.step(g)
    expect(sc.lastComputed).toBeGreaterThan(0)
    expect(sc.lastComputed).toBeLessThan(tiles)
    same(g)
  })

  it('cuts a centred patch and refuses one leaving the frame', () => {
    const f = { w: 30, h: 30, data: new Uint8Array(30 * 30 * 3).fill(255) }
    const x = new Float32Array(WARD_NET.patch ** 2 * 3)
    expect(cutInto(f, 15, 15, x)).toBe(true)
    expect(x[0]).toBeCloseTo(0.5)
    expect(cutInto(f, 5, 15, x)).toBe(false)
  })
})
