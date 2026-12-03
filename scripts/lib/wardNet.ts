/**
 * Small ward network for the minimap (03/12, docs/moteur/RAPPORT_03-12_minimap_contexte.md § 3.2 quater-quinquies).
 * STOPPED on 03/12 (Chief, rule 3: thresholds not reached): kept in scripts/ only, out of the app, to resume with more
 * recorded games. Plain TypeScript on Float32Arrays: no dependency, CPU only, offline. The weights are a
 * file shipped with the app, read as numbers (magic, version, exact length checked): nothing is evaluated or
 * deserialised as objects, nothing is fetched.
 *
 * Input: a 17 × 17 RGB cut of the minimap (HWC, bytes) centred on a place. Output: the probabilities of
 * none / stealth / control / farsight ward at the centre.
 *   conv 3×3 3→12 ReLU (15×15) → max-pool 2 (7×7) → conv 3×3 12→24 ReLU (5×5) → conv 3×3 24→24 ReLU (3×3)
 *   → dense 216→32 ReLU → dense 32→4 → softmax.
 */

export const WARD_NET = {
  version: 1,
  patch: 17,
  classes: ['none', 'stealth', 'control', 'farsight'] as const,
  c1: 12, c2: 24, c3: 24, hidden: 32,
} as const

export type WardNetClass = (typeof WARD_NET.classes)[number]

export interface WardNetWeights {
  w1: Float32Array; b1: Float32Array
  w2: Float32Array; b2: Float32Array
  w3: Float32Array; b3: Float32Array
  w4: Float32Array; b4: Float32Array
  w5: Float32Array; b5: Float32Array
}

/** Lengths of the weight arrays, in file order. */
export function wardNetShapes(n = WARD_NET): Array<[keyof WardNetWeights, number]> {
  const flat = 3 * 3 * n.c3
  return [
    ['w1', n.c1 * 3 * 3 * 3], ['b1', n.c1],
    ['w2', n.c2 * 3 * 3 * n.c1], ['b2', n.c2],
    ['w3', n.c3 * 3 * 3 * n.c2], ['b3', n.c3],
    ['w4', n.hidden * flat], ['b4', n.hidden],
    ['w5', n.classes.length * n.hidden], ['b5', n.classes.length],
  ]
}

const MAGIC = 0x54454e57 // 'WNET' little-endian
/** No trained weight comes near this (Cyber's review, 03/12: every value finite and bounded). */
export const WEIGHT_BOUND = 100

/*
 * Cyber's rules for wiring this network into the reader (03/12, docs/AUDIT_SECURITE.md), not wired yet:
 * the weights file is read only from the app's package (never userData, never the network); its sha256 is pinned in
 * a test; any failure turns the network off (back to « — »); input size and compute time are bounded, in the
 * background. The training cuts come from recordings and stay out of the repository.
 */

/** File: u32 magic, u32 version, u32 count, then `count` float32 (little-endian), the arrays of `wardNetShapes` in order. */
export function encodeWardNet(w: WardNetWeights): Uint8Array {
  const shapes = wardNetShapes()
  const count = shapes.reduce((a, [, n]) => a + n, 0)
  const buf = new ArrayBuffer(12 + 4 * count)
  const dv = new DataView(buf)
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, WARD_NET.version, true); dv.setUint32(8, count, true)
  let o = 12
  for (const [k, n] of shapes) { const a = w[k]; if (a.length !== n) throw new Error(`ward net: ${k} has ${a.length} values, ${n} expected`); for (let i = 0; i < n; i++, o += 4) dv.setFloat32(o, a[i], true) }
  return new Uint8Array(buf)
}

/** Null when the bytes are not a ward net of this version and shape, or hold a non-finite number. */
export function decodeWardNet(bytes: Uint8Array): WardNetWeights | null {
  const shapes = wardNetShapes()
  const count = shapes.reduce((a, [, n]) => a + n, 0)
  if (bytes.byteLength !== 12 + 4 * count) return null
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (dv.getUint32(0, true) !== MAGIC || dv.getUint32(4, true) !== WARD_NET.version || dv.getUint32(8, true) !== count) return null
  const out = {} as WardNetWeights
  let o = 12
  for (const [k, n] of shapes) {
    const a = new Float32Array(n)
    for (let i = 0; i < n; i++, o += 4) { const v = dv.getFloat32(o, true); if (!Number.isFinite(v) || Math.abs(v) > WEIGHT_BOUND) return null; a[i] = v }
    out[k] = a
  }
  return out
}

// ── Layers (HWC, valid convolutions) ────────────────────────────────────────────────────────────────────────────

/** 3 × 3 valid convolution + bias + ReLU. Weights [out][ky][kx][in]. */
export function conv3(inp: Float32Array, S: number, Cin: number, w: Float32Array, b: Float32Array, Cout: number, out: Float32Array): void {
  const So = S - 2
  for (let y = 0; y < So; y++) for (let x = 0; x < So; x++) {
    const ob = (y * So + x) * Cout
    for (let o = 0; o < Cout; o++) {
      let s = b[o]
      const wb = o * 9 * Cin
      for (let ky = 0; ky < 3; ky++) {
        const ib = ((y + ky) * S + x) * Cin, kb = wb + ky * 3 * Cin
        for (let j = 0; j < 3 * Cin; j++) s += inp[ib + j] * w[kb + j]
      }
      out[ob + o] = s > 0 ? s : 0
    }
  }
}

/** 2 × 2 max-pool, stride 2 (the last odd row and column dropped). `arg` receives the index of each max in `inp`. */
export function pool2(inp: Float32Array, S: number, C: number, out: Float32Array, arg?: Int32Array): void {
  const So = S >> 1
  for (let y = 0; y < So; y++) for (let x = 0; x < So; x++) for (let c = 0; c < C; c++) {
    let bi = ((2 * y) * S + 2 * x) * C + c, bv = inp[bi]
    for (const [dy, dx] of [[0, 1], [1, 0], [1, 1]]) { const i = ((2 * y + dy) * S + 2 * x + dx) * C + c; if (inp[i] > bv) { bv = inp[i]; bi = i } }
    const o = (y * So + x) * C + c
    out[o] = bv
    if (arg) arg[o] = bi
  }
}

/** Dense layer: out[o] = b[o] + Σ w[o][i] in[i], ReLU when asked. */
export function dense(inp: Float32Array, nIn: number, w: Float32Array, b: Float32Array, nOut: number, out: Float32Array, relu: boolean): void {
  for (let o = 0; o < nOut; o++) {
    let s = b[o]
    const wb = o * nIn
    for (let i = 0; i < nIn; i++) s += inp[i] * w[wb + i]
    out[o] = relu && s < 0 ? 0 : s
  }
}

export function softmax(z: Float32Array, out: Float32Array): void {
  let m = -Infinity
  for (let i = 0; i < z.length; i++) m = Math.max(m, z[i])
  let s = 0
  for (let i = 0; i < z.length; i++) { out[i] = Math.exp(z[i] - m); s += out[i] }
  for (let i = 0; i < z.length; i++) out[i] /= s
}

/** Activations of one forward pass, kept for training. */
export interface WardNetActs { x: Float32Array; a1: Float32Array; p1: Float32Array; arg1: Int32Array; a2: Float32Array; a3: Float32Array; h: Float32Array; z: Float32Array; p: Float32Array }

export function wardNetActs(n = WARD_NET): WardNetActs {
  const S = n.patch, S1 = S - 2, P1 = S1 >> 1, S2 = P1 - 2, S3 = S2 - 2
  return {
    x: new Float32Array(S * S * 3), a1: new Float32Array(S1 * S1 * n.c1), p1: new Float32Array(P1 * P1 * n.c1), arg1: new Int32Array(P1 * P1 * n.c1),
    a2: new Float32Array(S2 * S2 * n.c2), a3: new Float32Array(S3 * S3 * n.c3), h: new Float32Array(n.hidden), z: new Float32Array(n.classes.length), p: new Float32Array(n.classes.length),
  }
}

/** Forward pass on `acts.x` (already filled, values in −0.5 … 0.5); the probabilities end in `acts.p`. */
export function wardNetForward(w: WardNetWeights, acts: WardNetActs, n = WARD_NET): Float32Array {
  const S = n.patch, S1 = S - 2, P1 = S1 >> 1, S2 = P1 - 2, S3 = S2 - 2
  conv3(acts.x, S, 3, w.w1, w.b1, n.c1, acts.a1)
  pool2(acts.a1, S1, n.c1, acts.p1, acts.arg1)
  conv3(acts.p1, P1, n.c1, w.w2, w.b2, n.c2, acts.a2)
  conv3(acts.a2, S2, n.c2, w.w3, w.b3, n.c3, acts.a3)
  dense(acts.a3, S3 * S3 * n.c3, w.w4, w.b4, n.hidden, acts.h, true)
  dense(acts.h, n.hidden, w.w5, w.b5, n.classes.length, acts.z, false)
  softmax(acts.z, acts.p)
  return acts.p
}

/** The probabilities of a dense scan: centre of cell (i, j) = (x0 + 2 i, y0 + 2 j); 4 values per cell. */
export interface WardNetMap { x0: number; y0: number; nx: number; ny: number; p: Float32Array }

/**
 * The network on every even-offset centre of a rectangle of the frame (2 px step), sharing the convolutions between
 * neighbouring centres: identical to `wardNetForward` on each 17 × 17 cut, several times cheaper. The rectangle is
 * clamped to the frame and its corner moved to even coordinates so the pooling cells stay the same.
 */
export function wardNetDense(frame: { w: number; h: number; data: Uint8Array }, w: WardNetWeights, rect?: { x: number; y: number; w: number; h: number }, n = WARD_NET): WardNetMap | null {
  const r0 = rect ?? { x: 0, y: 0, w: frame.w, h: frame.h }
  const x = Math.max(0, r0.x) & ~1, y = Math.max(0, r0.y) & ~1
  const W = Math.min(frame.w, r0.x + r0.w) - x, H = Math.min(frame.h, r0.y + r0.h) - y
  if (W < n.patch || H < n.patch) return null
  // Input crop, normalised.
  const inp = new Float32Array(W * H * 3)
  for (let yy = 0; yy < H; yy++) { const s = ((y + yy) * frame.w + x) * 3, d = yy * W * 3; for (let i = 0; i < W * 3; i++) inp[d + i] = frame.data[s + i] / 255 - 0.5 }
  // conv1 on every pixel (rectangular valid conv), then 2 × 2 pooling from the even corner.
  const W1 = W - 2, H1 = H - 2
  const a1 = convRect(inp, W, H, 3, w.w1, w.b1, n.c1)
  const Wp = W1 >> 1, Hp = H1 >> 1
  const p1 = new Float32Array(Wp * Hp * n.c1)
  for (let j = 0; j < Hp; j++) for (let i = 0; i < Wp; i++) for (let c = 0; c < n.c1; c++) {
    const at = (dy: number, dx: number) => a1[((2 * j + dy) * W1 + 2 * i + dx) * n.c1 + c]
    p1[(j * Wp + i) * n.c1 + c] = Math.max(at(0, 0), at(0, 1), at(1, 0), at(1, 1))
  }
  const a2 = convRect(p1, Wp, Hp, n.c1, w.w2, w.b2, n.c2)
  const W2 = Wp - 2, H2 = Hp - 2
  const a3 = convRect(a2, W2, H2, n.c2, w.w3, w.b3, n.c3)
  const W3 = W2 - 2, H3 = H2 - 2
  const nx = W3 - 2, ny = H3 - 2
  if (nx <= 0 || ny <= 0) return null
  const flat = 9 * n.c3, K = n.classes.length
  const v = new Float32Array(flat), h = new Float32Array(n.hidden), z = new Float32Array(K), pr = new Float32Array(K)
  const p = new Float32Array(nx * ny * K)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let k = 0
    for (let dy = 0; dy < 3; dy++) { const b = ((j + dy) * W3 + i) * n.c3; for (let q = 0; q < 3 * n.c3; q++) v[k++] = a3[b + q] }
    dense(v, flat, w.w4, w.b4, n.hidden, h, true)
    dense(h, n.hidden, w.w5, w.b5, K, z, false)
    softmax(z, pr)
    p.set(pr, (j * nx + i) * K)
  }
  return { x0: x + (n.patch >> 1), y0: y + (n.patch >> 1), nx, ny, p }
}

/**
 * Scans the successive frames of one video: the frame is cut in tiles, and a tile is computed again only when one of
 * its pixels (with the network's reach around it) moved by more than `diff` on a channel since the tile was last
 * computed. Elsewhere the previous probabilities stand, which are those of an unchanged input.
 */
export class WardNetScanner {
  readonly nx: number
  readonly ny: number
  readonly x0: number
  readonly y0: number
  /** 4 probabilities per cell of the whole frame, kept up to date by `step`. */
  readonly p: Float32Array
  private refs: Array<Uint8Array | null>
  /** Tiles computed at the last `step`, and in all. */
  lastComputed = 0
  computed = 0
  constructor(private w: WardNetWeights, readonly W: number, readonly H: number, private tile = 20, private diff = 24, private n = WARD_NET) {
    this.nx = Math.floor((W - 2) / 2) - 6
    this.ny = Math.floor((H - 2) / 2) - 6
    this.x0 = n.patch >> 1
    this.y0 = n.patch >> 1
    this.p = new Float32Array(Math.max(0, this.nx * this.ny * 4))
    this.refs = new Array(Math.ceil(this.nx / tile) * Math.ceil(this.ny / tile)).fill(null)
  }

  /** The pixel rectangle that tile (ti, tj) reads. */
  private rectOf(ti: number, tj: number) {
    const i0 = ti * this.tile, j0 = tj * this.tile
    const ni = Math.min(this.tile, this.nx - i0), nj = Math.min(this.tile, this.ny - j0)
    return { i0, j0, ni, nj, x: 2 * i0, y: 2 * j0, w: 2 * ni + 15, h: 2 * nj + 15 }
  }

  step(frame: { w: number; h: number; data: Uint8Array }): void {
    if (frame.w !== this.W || frame.h !== this.H) throw new Error('ward net scanner: frame size changed')
    const tx = Math.ceil(this.nx / this.tile), ty = Math.ceil(this.ny / this.tile)
    this.lastComputed = 0
    for (let tj = 0; tj < ty; tj++) for (let ti = 0; ti < tx; ti++) {
      const r = this.rectOf(ti, tj)
      const k = tj * tx + ti
      const ref = this.refs[k]
      let changed = !ref
      if (ref) {
        outer: for (let y = 0; y < r.h; y++) {
          const s = ((r.y + y) * frame.w + r.x) * 3, d = y * r.w * 3
          for (let q = 0; q < r.w * 3; q++) if (Math.abs(frame.data[s + q] - ref[d + q]) > this.diff) { changed = true; break outer }
        }
      }
      if (!changed) continue
      const m = wardNetDense(frame, this.w, r, this.n)
      if (!m || m.nx !== r.ni || m.ny !== r.nj) throw new Error('ward net scanner: tile shape')
      for (let j = 0; j < r.nj; j++) this.p.set(m.p.subarray(j * r.ni * 4, (j + 1) * r.ni * 4), ((r.j0 + j) * this.nx + r.i0) * 4)
      const copy = ref ?? new Uint8Array(r.w * r.h * 3)
      for (let y = 0; y < r.h; y++) copy.set(frame.data.subarray(((r.y + y) * frame.w + r.x) * 3, ((r.y + y) * frame.w + r.x + r.w) * 3), y * r.w * 3)
      this.refs[k] = copy
      this.lastComputed++
      this.computed++
    }
  }
}

/** 3 × 3 valid convolution + ReLU on a W × H × Cin map. */
function convRect(inp: Float32Array, W: number, H: number, Cin: number, w: Float32Array, b: Float32Array, Cout: number): Float32Array {
  const Wo = W - 2, Ho = H - 2
  const out = new Float32Array(Wo * Ho * Cout)
  for (let y = 0; y < Ho; y++) for (let x = 0; x < Wo; x++) {
    const ob = (y * Wo + x) * Cout
    for (let o = 0; o < Cout; o++) {
      let s = b[o]
      const wb = o * 9 * Cin
      for (let ky = 0; ky < 3; ky++) {
        const ib = ((y + ky) * W + x) * Cin, kb = wb + ky * 3 * Cin
        for (let q = 0; q < 3 * Cin; q++) s += inp[ib + q] * w[kb + q]
      }
      out[ob + o] = s > 0 ? s : 0
    }
  }
  return out
}

/** Fills `acts.x` with the 17 × 17 cut of an RGB frame centred on (cx, cy); false when it leaves the frame. */
export function cutInto(frame: { w: number; h: number; data: Uint8Array }, cx: number, cy: number, x: Float32Array, n = WARD_NET): boolean {
  const H = n.patch >> 1
  if (cx - H < 0 || cy - H < 0 || cx + H >= frame.w || cy + H >= frame.h) return false
  let k = 0
  for (let y = cy - H; y <= cy + H; y++) {
    const row = (y * frame.w + cx - H) * 3
    for (let i = 0; i < n.patch * 3; i++) x[k++] = frame.data[row + i] / 255 - 0.5
  }
  return true
}
