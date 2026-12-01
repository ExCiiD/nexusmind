// Lot 15 corr. 8: turns the HD award frames (docs/design/refonte-ui/cadres-v3/hd) into src/assets/frames/<name>.webp (720 x 1260,
// the frame box at 2x) and prints each frame's measured opening as fractions of the frame box, for AwardFrame.tsx (FRAME_OPENINGS).
// Same measure as the prototype (v2/41-lobby-reveal.html openingOf): flood from the centre of a 120 x 210 copy.
// Run: node scripts/dev/process-hd-frames.mjs
import sharp from 'sharp'

const root = 'D:/DEV/NexusMind/NexusMind/'
const names = ['mvp', 'grinder', 'addicted', 'mvp-grinder', 'mvp-addicted', 'grinder-addicted', 'triple']
const W = 720, H = 1260
const out = {}
for (const n of names) {
  const src = `${root}docs/design/refonte-ui/cadres-v3/hd/${n}.webp`
  await sharp(src).resize(W, H, { fit: 'fill' }).webp({ quality: 88, effort: 5 }).toFile(`${root}src/assets/frames/${n}.webp`)
  const w = 120, h = 210
  const d = await sharp(src).resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
  const open = (i, j) => d[(j * w + i) * 4 + 3] < 60
  const cx = w >> 1, cy = (h * 0.48) | 0
  let l = cx, r = cx, t = cy, bt = cy
  while (l > 0 && open(l - 1, cy)) l--
  while (r < w - 1 && open(r + 1, cy)) r++
  while (t > 0 && open(cx, t - 1)) t--
  while (bt < h - 1 && open(cx, bt + 1)) bt++
  for (const i of [l + (((r - l) * 0.2) | 0), l + (((r - l) * 0.8) | 0)]) {
    let tt = cy, bb = cy
    while (tt > 0 && open(i, tt - 1)) tt--
    while (bb < h - 1 && open(i, bb + 1)) bb++
    t = Math.max(t, tt); bt = Math.min(bt, bb)
  }
  for (const j of [t + (((bt - t) * 0.15) | 0), t + (((bt - t) * 0.85) | 0)]) {
    let ll = cx, rr = cx
    while (ll > 0 && open(ll - 1, j)) ll--
    while (rr < w - 1 && open(rr + 1, j)) rr++
    l = Math.max(l, ll); r = Math.min(r, rr)
  }
  out[n] = { l: +(l / w).toFixed(4), t: +(t / h).toFixed(4), r: +(1 - (r + 1) / w).toFixed(4), b: +(1 - (bt + 1) / h).toFixed(4) }
}
console.log(JSON.stringify(out, null, 1))
