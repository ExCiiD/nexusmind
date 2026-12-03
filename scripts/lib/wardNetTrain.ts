/**
 * Training side of the ward network (03/12, RAPPORT_03-12_minimap_contexte.md § 3.2 quater): initialisation, the
 * hand-written backward pass of scripts/lib/wardNet.ts and Adam. Scripts only, never shipped in the app.
 */
import { WARD_NET, wardNetShapes, type WardNetActs, type WardNetWeights } from './wardNet'

export function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** He initialisation (biases at 0). */
export function initWardNet(rand: () => number): WardNetWeights {
  const n = WARD_NET
  const fanIn: Record<string, number> = { w1: 27, w2: 9 * n.c1, w3: 9 * n.c2, w4: 9 * n.c3, w5: n.hidden }
  const out = {} as WardNetWeights
  for (const [k, len] of wardNetShapes()) {
    const a = new Float32Array(len)
    if (k.startsWith('w')) {
      const sd = Math.sqrt(2 / fanIn[k])
      for (let i = 0; i < len; i++) { const u = Math.max(1e-12, rand()), v = rand(); a[i] = sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }
    }
    out[k] = a
  }
  return out
}

export const zerosLike = (w: WardNetWeights): WardNetWeights => Object.fromEntries(Object.entries(w).map(([k, a]) => [k, new Float32Array((a as Float32Array).length)])) as unknown as WardNetWeights

/** Backward of a 3 × 3 valid conv + ReLU (its output `out` is post-ReLU). Adds to dw, db and, when given, dIn. */
function conv3Back(inp: Float32Array, S: number, Cin: number, w: Float32Array, out: Float32Array, dOut: Float32Array, Cout: number, dw: Float32Array, db: Float32Array, dIn: Float32Array | null): void {
  const So = S - 2
  for (let y = 0; y < So; y++) for (let x = 0; x < So; x++) {
    const ob = (y * So + x) * Cout
    for (let o = 0; o < Cout; o++) {
      if (out[ob + o] <= 0) continue
      const g = dOut[ob + o]
      if (g === 0) continue
      db[o] += g
      const wb = o * 9 * Cin
      for (let ky = 0; ky < 3; ky++) {
        const ib = ((y + ky) * S + x) * Cin, kb = wb + ky * 3 * Cin
        for (let j = 0; j < 3 * Cin; j++) { dw[kb + j] += g * inp[ib + j]; if (dIn) dIn[ib + j] += g * w[kb + j] }
      }
    }
  }
}

export interface Grads { g: WardNetWeights; da3: Float32Array; da2: Float32Array; dp1: Float32Array; da1: Float32Array; dh: Float32Array; dz: Float32Array }

export function makeGrads(w: WardNetWeights, acts: WardNetActs): Grads {
  return { g: zerosLike(w), da3: new Float32Array(acts.a3.length), da2: new Float32Array(acts.a2.length), dp1: new Float32Array(acts.p1.length), da1: new Float32Array(acts.a1.length), dh: new Float32Array(acts.h.length), dz: new Float32Array(acts.z.length) }
}

/** Adds the gradient of weight × cross-entropy(p, label) to `gr.g`, after `wardNetForward` filled `acts`. Returns the loss. */
export function wardNetBackward(w: WardNetWeights, acts: WardNetActs, label: number, weight: number, gr: Grads): number {
  const n = WARD_NET
  const S = n.patch, S1 = S - 2, P1 = S1 >> 1, S2 = P1 - 2, S3 = S2 - 2, flat = S3 * S3 * n.c3, K = n.classes.length
  const { g } = gr
  for (let k = 0; k < K; k++) gr.dz[k] = weight * (acts.p[k] - (k === label ? 1 : 0))
  // Dense 2.
  gr.dh.fill(0)
  for (let o = 0; o < K; o++) {
    const d = gr.dz[o]
    g.b5[o] += d
    for (let i = 0; i < n.hidden; i++) { g.w5[o * n.hidden + i] += d * acts.h[i]; gr.dh[i] += d * w.w5[o * n.hidden + i] }
  }
  // Dense 1 (ReLU).
  gr.da3.fill(0)
  for (let o = 0; o < n.hidden; o++) {
    if (acts.h[o] <= 0) continue
    const d = gr.dh[o]
    g.b4[o] += d
    const wb = o * flat
    for (let i = 0; i < flat; i++) { g.w4[wb + i] += d * acts.a3[i]; gr.da3[i] += d * w.w4[wb + i] }
  }
  gr.da2.fill(0)
  conv3Back(acts.a2, S2, n.c2, w.w3, acts.a3, gr.da3, n.c3, g.w3, g.b3, gr.da2)
  gr.dp1.fill(0)
  conv3Back(acts.p1, P1, n.c1, w.w2, acts.a2, gr.da2, n.c2, g.w2, g.b2, gr.dp1)
  gr.da1.fill(0)
  for (let i = 0; i < gr.dp1.length; i++) gr.da1[acts.arg1[i]] += gr.dp1[i]
  conv3Back(acts.x, S, 3, w.w1, acts.a1, gr.da1, n.c1, g.w1, g.b1, null)
  return -weight * Math.log(Math.max(1e-12, acts.p[label]))
}

export class Adam {
  private m: WardNetWeights
  private v: WardNetWeights
  private t = 0
  constructor(w: WardNetWeights, private lr = 1e-3, private b1 = 0.9, private b2 = 0.999, private eps = 1e-8, private decay = 1e-4) { this.m = zerosLike(w); this.v = zerosLike(w) }
  setLr(lr: number): void { this.lr = lr }
  /** One step with the summed gradient `g` of `count` examples; zeroes `g`. */
  step(w: WardNetWeights, g: WardNetWeights, count: number): void {
    this.t++
    const c1 = 1 - this.b1 ** this.t, c2 = 1 - this.b2 ** this.t
    for (const [k] of wardNetShapes()) {
      const p = w[k], gg = g[k], m = this.m[k], v = this.v[k]
      const wd = k.startsWith('w') ? this.decay : 0
      for (let i = 0; i < p.length; i++) {
        const d = gg[i] / count + wd * p[i]
        m[i] = this.b1 * m[i] + (1 - this.b1) * d
        v[i] = this.b2 * v[i] + (1 - this.b2) * d * d
        p[i] -= (this.lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + this.eps)
        gg[i] = 0
      }
    }
  }
}
