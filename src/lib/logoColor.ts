/**
 * A logo's main colour (the user, 04/12: the reward card's frame takes the shade of the tournament logo's main colour;
 * no logo → the frame unchanged). From the logo's pixels (RGBA, a small drawing of it): the most present hue among the
 * coloured pixels (transparent, near-black, near-white and grey pixels left out), weighted by saturation; its pixels'
 * mean colour. A logo without a clear colour (grey, black and white) → null: the frame keeps its own metal.
 */
export function mainColorOf(rgba: ArrayLike<number>): string | null {
  const BINS = 24
  const w = new Array<number>(BINS).fill(0)
  const sum = Array.from({ length: BINS }, () => [0, 0, 0])
  let opaque = 0
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue
    opaque++
    const r = rgba[i] / 255, g = rgba[i + 1] / 255, b = rgba[i + 2] / 255
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
    if (l < 0.1 || l > 0.94 || d < 0.08) continue
    const s = d / (1 - Math.abs(2 * l - 1))
    if (s < 0.25) continue
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h = (h * 60 + 360) % 360
    const k = Math.min(BINS - 1, Math.floor(h / (360 / BINS)))
    w[k] += s
    sum[k][0] += rgba[i] * s; sum[k][1] += rgba[i + 1] * s; sum[k][2] += rgba[i + 2] * s
  }
  if (!opaque) return null
  // The best hue with its two neighbours (a hue split across two bins).
  let best = -1, bestW = 0
  for (let k = 0; k < BINS; k++) { const v = w[(k + BINS - 1) % BINS] + w[k] + w[(k + 1) % BINS]; if (v > bestW) { bestW = v; best = k } }
  // Colour on at least 6 % of the logo (saturation-weighted), else no clear colour.
  if (best < 0 || bestW < opaque * 0.06) return null
  let r = 0, g = 0, b = 0, n = 0
  for (const k of [(best + BINS - 1) % BINS, best, (best + 1) % BINS]) { r += sum[k][0]; g += sum[k][1]; b += sum[k][2]; n += w[k] }
  const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}
