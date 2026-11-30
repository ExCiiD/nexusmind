// Turns the user's award frame art (Midjourney PNGs on black, docs/design/refonte-ui/frames-src/<name>.png) into the
// card frames the app loads (src/assets/frames/<name>.webp) and their placement (src/components/team/awardFrameGeometry.ts).
// node scripts/dev/process-award-frames.mjs [name…]   (default: every PNG in frames-src)
//
// 1. Transparency. The black is removed outside AND inside the frame, never in the metal:
//    - "background" = the dark pixels (max channel < FLOOD) reached by a flood fill from the image border and from the
//      centre, plus the small enclosed islands it surrounds (sparks or embers in the opening, < ISLAND px), plus a
//      1-pixel ring of dark edge pixels around it (anti-aliasing);
//    - a background pixel is un-multiplied from black: alpha = brightness (max channel / 255), colour = pixel / alpha,
//      so over black it looks exactly like the source and the gold / orange glow fades smoothly, with no black halo;
//      under CUT (the near-black fill, e.g. the dark red inside Addicted) alpha ramps down to 0;
//    - every other pixel stays opaque, so dark navy or blue metal keeps no hole.
// 2. Fit. The frame's opening (its inner rail, found from the centre outward) is scaled to OPEN of the frame box's
//    width (the box is the card + 6 % on each side, AwardFrame) and centred on the card, so the thick borders of this art
//    sit around the card instead of over its name. What sticks out (borders, crown, wings) overflows the box; the
//    placement goes to the geometry file.
// 3. WebP, alpha kept, quality lowered until the file is under MAX_KB.
import sharp from 'sharp'
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { basename } from 'node:path'

const SRC = 'docs/design/refonte-ui/frames-src'
const OUT = 'src/assets/frames'
const GEOMETRY = 'src/components/team/awardFrameGeometry.ts'
const FLOOD = 44
const CUT = 34
const ISLAND = 4000
// Art whose opening is not black but a dark painted fill (Addicted: dark red smoke with embers): a second flood from the
// centre with a higher threshold clears it, stopped by the bright inner rail, and only light above CUT keeps (the
// embers). Only for art whose inner rail is bright: a dark rail would let it leak into the metal.
const INTERIOR = { addicted: { flood: 60, cut: 46 } }
// Pixels of the frame box (card + 6 % a side) in the export, and the share of its width the opening leaves visible.
const BOX_PX = 380
const OPEN = 0.8
const BOX_RATIO = 1.75
const MAX_KB = 150

const names = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(SRC).filter((f) => f.endsWith('.png')).map((f) => basename(f, '.png'))

async function convert(name) {
  const { data, info } = await sharp(`${SRC}/${name}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const W = info.width
  const H = info.height
  const N = W * H
  const maxc = new Uint8Array(N)
  for (let p = 0; p < N; p++) maxc[p] = Math.max(data[p * 3], data[p * 3 + 1], data[p * 3 + 2])

  // Flood fill of the dark background from the border and the centre.
  const bg = new Uint8Array(N)
  const stack = []
  const seed = (p) => { if (!bg[p] && maxc[p] < FLOOD) { bg[p] = 1; stack.push(p) } }
  for (let x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x) }
  for (let y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1) }
  seed((H >> 1) * W + (W >> 1))
  while (stack.length) {
    const p = stack.pop()
    const x = p % W
    if (x > 0) seed(p - 1)
    if (x < W - 1) seed(p + 1)
    if (p >= W) seed(p - W)
    if (p < N - W) seed(p + W)
  }
  // A painted opening (INTERIOR): flood again from the centre, higher threshold, marked 4.
  const inner = INTERIOR[name]
  if (inner) {
    const fill = (p) => { if (bg[p] !== 4 && maxc[p] < inner.flood) { bg[p] = 4; stack.push(p) } }
    fill((H >> 1) * W + (W >> 1))
    while (stack.length) {
      const p = stack.pop()
      const x = p % W
      if (x > 0) fill(p - 1)
      if (x < W - 1) fill(p + 1)
      if (p >= W) fill(p - W)
      if (p < N - W) fill(p + W)
    }
  }
  // Small islands the background surrounds (sparks, embers) join it: they keep only their own light.
  const seen = new Uint8Array(N)
  for (let p0 = 0; p0 < N; p0++) {
    if (bg[p0] || seen[p0]) continue
    const comp = [p0]
    seen[p0] = 1
    let touchesBorder = false
    for (let i = 0; i < comp.length && comp.length <= ISLAND; i++) {
      const p = comp[i]
      const x = p % W
      if (x === 0 || x === W - 1 || p < W || p >= N - W) touchesBorder = true
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
        if (q < 0 || q >= N || bg[q] || seen[q]) continue
        seen[q] = 1
        comp.push(q)
      }
    }
    if (!touchesBorder && comp.length <= ISLAND) for (const p of comp) bg[p] = 2
    else for (const p of comp) seen[p] = 1
  }
  // The anti-aliased ring: dark pixels touching the background.
  const ring = []
  for (let p = 0; p < N; p++) {
    if (bg[p] || maxc[p] >= 90) continue
    const x = p % W
    if ((x > 0 && bg[p - 1]) || (x < W - 1 && bg[p + 1]) || (p >= W && bg[p - W]) || (p < N - W && bg[p + W])) ring.push(p)
  }
  for (const p of ring) bg[p] = 3

  const rgba = Buffer.alloc(N * 4)
  for (let p = 0; p < N; p++) {
    const r = data[p * 3]
    const g = data[p * 3 + 1]
    const b = data[p * 3 + 2]
    if (!bg[p]) { rgba.set([r, g, b, 255], p * 4); continue }
    const m = maxc[p]
    // Un-multiply from black; ramp to 0 under CUT (the near-black fill) so no veil stays.
    const cut = bg[p] === 4 || (bg[p] === 2 && inner) ? inner.cut : CUT
    const ramp = m <= cut ? 0 : Math.min(1, (m - cut) / cut)
    const a = (m / 255) * ramp
    if (a <= 0) { rgba.set([0, 0, 0, 0], p * 4); continue }
    const k = 255 / m
    rgba.set([Math.min(255, Math.round(r * k)), Math.min(255, Math.round(g * k)), Math.min(255, Math.round(b * k)), Math.round(a * 255)], p * 4)
  }

  // Bounds of what is visible.
  let x0 = W, y0 = H, x1 = -1, y1 = -1
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (rgba[(y * W + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  // The opening: from the centre outward, the first solid run (4 px of alpha > 200: the inner rail, not a spark),
  // median of 3 rows (40 / 50 / 60 %) and 2 columns (35 / 65 %).
  const solid = (x, y) => rgba[(y * W + x) * 4 + 3] > 200
  const scan = (x, y, dx, dy) => {
    let run = 0
    for (;;) {
      x += dx; y += dy
      if (x < 0 || y < 0 || x >= W || y >= H) return [x - dx, y - dy]
      run = solid(x, y) ? run + 1 : 0
      if (run === 4) return [x - 3 * dx, y - 3 * dy]
    }
  }
  const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1]
  const cx = W >> 1
  const cy = H >> 1
  const rows = [0.4, 0.5, 0.6].map((f) => Math.round(H * f))
  const cols = [0.35, 0.65].map((f) => Math.round(W * f))
  const ol = median(rows.map((y) => scan(cx, y, -1, 0)[0]))
  const or = median(rows.map((y) => scan(cx, y, 1, 0)[0]))
  const ot = Math.max(...cols.map((x) => scan(x, cy, 0, -1)[1]))
  const ob = Math.min(...cols.map((x) => scan(x, cy, 0, 1)[1]))

  // The opening keeps OPEN of the box's width visible (the card is 1 / 1.12 of the box, so ≈ 92 % of the card: its
  // vertical name and award badges stay readable), centred on the card; the borders and ornaments go around it.
  const boxW = BOX_PX
  const boxH = BOX_PX * BOX_RATIO
  const s = (OPEN * boxW) / (or - ol)
  const outW = Math.round((x1 - x0 + 1) * s)
  const outH = Math.round((y1 - y0 + 1) * s)
  const left = ((boxW / 2 - ((ol + or) / 2 - x0) * s) / boxW) * 100
  const top = ((boxH / 2 - ((ot + ob) / 2 - y0) * s) / boxH) * 100
  const width = (outW / boxW) * 100
  const height = (outH / boxH) * 100
  // The frame's real outer edge (its body, without crown or wings), for the streak fire that licks it: the sides at
  // mid-height from outside, the top and bottom just inside each side rail (clear of a central crown or gem).
  const solidOut = (x, y) => rgba[(y * W + x) * 4 + 3] > 128
  let bl = 0, br = W - 1
  while (bl < W && !solidOut(bl, cy)) bl++
  while (br > 0 && !solidOut(br, cy)) br--
  const inset = Math.round((br - bl) * 0.06)
  const edgeTop = (x) => { let y = 0; while (y < H && !solidOut(x, y)) y++; return y }
  const edgeBottom = (x) => { let y = H - 1; while (y > 0 && !solidOut(x, y)) y--; return y }
  const bt = Math.round((edgeTop(bl + inset) + edgeTop(br - inset)) / 2)
  const bb = Math.round((edgeBottom(bl + inset) + edgeBottom(br - inset)) / 2)
  const toX = (px) => left + ((px - x0) * s / boxW) * 100
  const toY = (py) => top + ((py - y0) * s / boxH) * 100

  const cropped = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
    .resize(outW, outH, { kernel: 'lanczos3' })
    .png().toBuffer()
  let q = 86
  let file = `${OUT}/${name}.webp`
  for (;;) {
    await sharp(cropped).webp({ quality: q, alphaQuality: 90, effort: 6 }).toFile(file)
    const kb = statSync(file).size / 1024
    if (kb <= MAX_KB || q <= 50) { console.log(`${file} ${outW}×${outH} ${kb.toFixed(0)} KB q${q}`); break }
    q -= 6
  }
  const r2 = (v) => Math.round(v * 100) / 100
  return [name, { left: r2(left), top: r2(top), width: r2(width), height: r2(height), outline: { x0: r2(toX(bl)), y0: r2(toY(bt)), x1: r2(toX(br)), y1: r2(toY(bb)) } }]
}

const geometry = {}
for (const n of names) {
  const [name, g] = await convert(n)
  geometry[name] = g
}
// Keep the geometry of frames not reprocessed this run (read back from the generated file's JSON block).
let previous = {}
try { previous = JSON.parse(/\/\* geometry \*\/ (\{[\s\S]*?\}) as/.exec(readFileSync(GEOMETRY, 'utf8'))[1]) } catch { /* first run */ }
const all = Object.fromEntries(Object.entries({ ...previous, ...geometry }).sort(([x], [y]) => x.localeCompare(y)))
writeFileSync(GEOMETRY, `// Generated by scripts/dev/process-award-frames.mjs: where each award frame image sits in the frame box (the card +
// 6 % on each side), in % of the box. A frame not listed (mvp, grinder) fills the box exactly.

export interface FrameGeometry {
  left: number; top: number; width: number; height: number
  /** The frame body's outer edge (no crown or wings), in % of the box: the streak fire licks it. */
  outline?: { x0: number; y0: number; x1: number; y1: number }
}

export const AWARD_FRAME_GEOMETRY: Partial<Record<string, FrameGeometry>> = /* geometry */ ${JSON.stringify(all)} as const
`)
console.log(JSON.stringify(all))
