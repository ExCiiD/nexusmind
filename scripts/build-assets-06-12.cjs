// 06/12 « second Midjourney batch »: turns the gitignored originals in assets/{etats-vides,succes,tournois,connexion,site,discord}
// into small webp files. CPU only (sharp). Usage: node scripts/build-assets-06-12.cjs
//
// Line art (empty-state pictos, achievement medallions, crests, level-up burst) is lifted off its grey/olive background
// (background = a median-filtered copy, so vignettes go too), trimmed, scaled to the same box, brought to the same stroke
// weight (grey dilation) and the same opacity, then split into two ALPHA MASKS:
//   <id>.webp        the neutral lines (ivory in the render): painted with the theme's text colour in the app;
//   <id>-accent.webp the coloured detail (gold, red, blue…): painted with the theme's accent (or the crest's own hue).
// So every palette, light Latte included, draws them in its own colours (CSS mask-image, src/components/art/LineArt.tsx).
const sharp = require('sharp')
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const SRC = path.join(ROOT, 'assets')
const ART = path.join(ROOT, 'src/assets/art')
const SITE = path.join(ROOT, 'site/public/assets/art')
for (const d of [ART, SITE]) fs.mkdirSync(d, { recursive: true })

/** [source, out id, box px, target stroke px at that box, kind] */
const LINE_ART = [
  ['etats-vides/aucune-partie.png', 'empty-games', 256, 3, 'picto'],
  ['etats-vides/aucun-tournoi.png', 'empty-tournament', 256, 3, 'picto'],
  ['etats-vides/tout-est-fait.png', 'empty-tasks', 256, 3, 'picto'],
  ['etats-vides/pas-d-equipe.png', 'empty-team', 256, 3, 'picto'],
  ['etats-vides/aucun-resultat.png', 'empty-search', 256, 3, 'picto'],
  ['etats-vides/hors-ligne.png', 'empty-offline', 256, 3, 'picto'],
  ...['combat', 'vision', 'economie', 'defense', 'couronne', 'serie', 'regularite', 'precision', 'rotations']
    .map((m) => [`succes/medaillon-${m}.png`, `medal-${m}`, 256, 3, 'medal']),
  ...['bouclier', 'chevron', 'losange', 'tour', 'hexagone'].map((c) => [`tournois/blason-${c}.png`, `crest-${c}`, 128, 5, 'crest']),
  // 07/12: the circle is a mesh of thin strands; at the others' stroke it turned into a grey disc.
  ['tournois/blason-cercle.png', 'crest-cercle', 128, 2, 'crest'],
  ['succes/montee-de-niveau.png', 'levelup-burst', 512, 0, 'burst'],
]

/** Plain pictures: [source, out dir, out name, width, height | null (keep ratio), quality] */
const PICTURES = [
  ['tournois/banniere-tournoi.png', ART, 'tournament-banner', 1600, null, 78],
  ['connexion/hero-connexion.png', ART, 'login-hero', 1600, null, 78],
  ['site/partage-lien.png', SITE, 'og-share', 1200, 630, 85],
  ['site/section-revue-bleu.png', SITE, 'section-revue', 1600, null, 72],
  ['site/section-stats-or.png', SITE, 'section-stats', 1600, null, 72],
  ['site/section-planning-vert.png', SITE, 'section-planning', 1600, null, 72],
  ['site/section-equipe-violet.png', SITE, 'section-equipe', 1600, null, 72],
  ['site/pied-de-page.png', SITE, 'footer-horizon', 1920, null, 72],
  ['discord/annonce-cadres.png', SITE, 'discord-awards', 1200, null, 80],
]

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

async function keyOut(file) {
  const img = sharp(file).removeAlpha()
  const { data, info } = await img.clone().raw().toBuffer({ resolveWithObject: true })
  const W = info.width, H = info.height
  // Background estimate: tiny copy, median (thin lines vanish), blown back up.
  const bg = await img.clone().resize(96, 96, { fit: 'fill' }).median(9).resize(W, H, { fit: 'fill', kernel: 'cubic' }).blur(8).raw().toBuffer()
  const rgba = Buffer.alloc(W * H * 4)
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    const d = Math.hypot(data[i] - bg[i], data[i + 1] - bg[i + 1], data[i + 2] - bg[i + 2])
    let a = clamp((d - 16) / 64)
    if (a < 0.1) a = 0
    for (let c = 0; c < 3; c++) rgba[j + c] = a > 0 ? clamp(Math.round((data[i + c] - bg[i + c] * (1 - a)) / a), 0, 255) : 0
    rgba[j + 3] = Math.round(a * 255)
  }
  return { rgba, W, H }
}

/** Bounding box of the drawing: rows / columns holding at least 4 clearly opaque pixels (stray grain ignored). */
function bbox(rgba, W, H, min = 90) {
  const rows = new Array(H).fill(0), cols = new Array(W).fill(0)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (rgba[(y * W + x) * 4 + 3] > min) { rows[y]++; cols[x]++ }
  const first = (a) => a.findIndex((n) => n >= 4), last = (a) => a.length - 1 - [...a].reverse().findIndex((n) => n >= 4)
  return { left: first(cols), top: first(rows), width: last(cols) - first(cols) + 1, height: last(rows) - first(rows) + 1 }
}

/** Typical stroke width: the lower runs of opaque pixels across rows and columns. */
function strokeWidth(rgba, S) {
  const runs = []
  const scan = (get) => {
    for (let a = 0; a < S; a++) {
      let n = 0
      for (let b = 0; b <= S; b++) {
        if (b < S && get(a, b) > 127) n++
        else { if (n > 0 && n < 24) runs.push(n); n = 0 }
      }
    }
  }
  scan((y, x) => rgba[(y * S + x) * 4 + 3])
  scan((x, y) => rgba[(y * S + x) * 4 + 3])
  if (!runs.length) return 1
  runs.sort((p, q) => p - q)
  return runs[Math.floor(runs.length * 0.4)]
}

/** Grey dilation by r px (disc), the colour following the strongest neighbour. */
function dilate(rgba, S, r) {
  if (r <= 0) return rgba
  const out = Buffer.from(rgba)
  const offs = []
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 0.5) offs.push([dx, dy])
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let best = -1, bi = 0
    for (const [dx, dy] of offs) {
      const xx = x + dx, yy = y + dy
      if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue
      const k = (yy * S + xx) * 4
      if (rgba[k + 3] > best) { best = rgba[k + 3]; bi = k }
    }
    const o = (y * S + x) * 4
    out[o] = rgba[bi]; out[o + 1] = rgba[bi + 1]; out[o + 2] = rgba[bi + 2]; out[o + 3] = best
  }
  return out
}

async function lineArt([src, id, S, stroke, kind]) {
  const redOnly = id === 'empty-offline'
  // 07/12: the hexagon was rendered violet on cream: its outer ring becomes the neutral outline, the inner rings the accent.
  const hexRings = id === 'crest-hexagone'
  const { rgba, W, H } = await keyOut(path.join(SRC, src))
  let sq
  if (kind === 'burst') {
    // Keep the whole square, fade it radially so no edge shows.
    sq = Buffer.from(await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).resize(S, S).raw().toBuffer())
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - S / 2 + 0.5, y - S / 2 + 0.5) / (S / 2)
      const f = 1 - clamp((r - 0.62) / 0.36)
      sq[(y * S + x) * 4 + 3] = Math.round(sq[(y * S + x) * 4 + 3] * f * f * (3 - 2 * f))
    }
  } else {
    const bb = bbox(rgba, W, H)
    const inner = Math.round(S * (kind === 'medal' ? 0.96 : 0.9))
    const piece = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).extract(bb)
      .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).raw().toBuffer()
    const pad = Math.floor((S - inner) / 2)
    sq = Buffer.from(await sharp({ create: { width: S, height: S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: piece, raw: { width: inner, height: inner, channels: 4 }, left: pad, top: pad }]).raw().toBuffer())
    const w = strokeWidth(sq, S)
    sq = dilate(sq, S, Math.max(0, Math.round((stroke - w) / 2)))
    // Same opacity everywhere: the strongest lines reach full alpha.
    const as = []
    for (let k = 3; k < sq.length; k += 4) if (sq[k] > 20) as.push(sq[k])
    as.sort((p, q) => p - q)
    const p95 = as[Math.floor(as.length * 0.95)] || 255
    for (let k = 3; k < sq.length; k += 4) sq[k] = clamp(Math.round((sq[k] * 255) / p95), 0, 255)
    // Medallions: some renders glow around the rims; drop the halo so every rim is a thin line.
    if (kind === 'medal') for (let k = 3; k < sq.length; k += 4) sq[k] = clamp(Math.round(((sq[k] - 150) * 255) / 105), 0, 255)
    console.log(id.padEnd(18), 'stroke', w, '→', stroke)
  }
  // Split: neutral (low chroma) vs accent (coloured).
  const neutral = Buffer.alloc(S * S * 4), accent = Buffer.alloc(S * S * 4)
  let accentInk = 0
  for (let k = 0; k < sq.length; k += 4) {
    const r = sq[k], g = sq[k + 1], b = sq[k + 2], a = sq[k + 3]
    const chroma = Math.max(r, g, b) - Math.min(r, g, b)
    const px = (k / 4) % S, py = Math.floor(k / 4 / S)
    let wAcc = clamp((chroma - 45) / 50)
    // Medallions: the rim and dial are the accent, the symbol inside the neutral line (the render mixes both on the rims).
    if (kind === 'medal') wAcc = Math.hypot(px - S / 2, py - S / 2) > S * 0.3 ? 1 : 0
    // Offline: only the red cut is the accent (the waveform's yellow is a neutral line).
    if (redOnly) wAcc = r > 140 && r - g > 50 && r - b > 40 ? 1 : 0
    if (hexRings) {
      const x = Math.abs(px - S / 2), y = Math.abs(py - S / 2)
      const d = Math.max(x / (Math.sqrt(3) / 2), y + x / Math.sqrt(3))
      // One inner line like the other crests: the two middle rings are dropped.
      if (d <= S * 0.4 && d > S * 0.25) { neutral.fill(255, k, k + 3); accent.fill(255, k, k + 3); continue }
      wAcc = d > S * 0.4 ? 0 : 1
    }
    if (kind === 'burst') wAcc = 1
    neutral.fill(255, k, k + 3); accent.fill(255, k, k + 3)
    neutral[k + 3] = Math.round(a * (1 - wAcc)); accent[k + 3] = Math.round(a * wAcc)
    accentInk += accent[k + 3]
  }
  const save = (buf, name) => sharp(buf, { raw: { width: S, height: S, channels: 4 } }).webp({ quality: 80, alphaQuality: 85 }).toFile(path.join(ART, `${name}.webp`))
  if (kind !== 'burst') await save(neutral, id)
  if (accentInk > 255 * 50) await save(accent, kind === 'burst' ? id : `${id}-accent`)
}

/**
 * 07/12: « Aucun moment à revoir » failed in Midjourney (every variant had a spike), so it is drawn here: a perfectly flat
 * gold line over a faint 1 px grid with tick marks, in the same 256 box and stroke weight as the other pictos.
 */
async function emptyMoments() {
  const S = 256, L = 14, R = 242, T = 70, B = 186, cols = 6, rows = 4
  const grid = []
  for (let i = 0; i <= cols; i++) { const x = L + ((R - L) * i) / cols; grid.push(`<line x1="${x}" y1="${T}" x2="${x}" y2="${B}"/>`) }
  for (let j = 0; j <= rows; j++) { const y = T + ((B - T) * j) / rows; grid.push(`<line x1="${L}" y1="${y}" x2="${R}" y2="${y}"/>`) }
  const ticks = []
  for (let i = 0; i <= cols * 2; i++) { const x = L + ((R - L) * i) / (cols * 2); ticks.push(`<line x1="${x}" y1="${B}" x2="${x}" y2="${B + (i % 2 ? 6 : 11)}"/>`) }
  for (let j = 0; j <= rows; j++) { const y = T + ((B - T) * j) / rows; ticks.push(`<line x1="${L - 9}" y1="${y}" x2="${L}" y2="${y}"/>`) }
  const mid = (T + B) / 2
  const neutral = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><g stroke="#fff" fill="none" stroke-linecap="round">
    <g stroke-width="2" opacity="0.4">${grid.join('')}</g>
    <g stroke-width="3">${ticks.join('')}<line x1="${L}" y1="${T - 4}" x2="${L}" y2="${B}"/><line x1="${L}" y1="${B}" x2="${R}" y2="${B}"/></g></g></svg>`
  const accent = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><g stroke="#fff" fill="none" stroke-width="4" stroke-linecap="round">
    <line x1="${L}" y1="${mid}" x2="${R}" y2="${mid}"/><circle cx="${(L + R) / 2}" cy="${mid}" r="7" stroke-width="3"/></g>
    <circle cx="${L}" cy="${mid}" r="5" fill="#fff"/><circle cx="${R}" cy="${mid}" r="5" fill="#fff"/></svg>`
  for (const [svg, name] of [[neutral, 'empty-moments'], [accent, 'empty-moments-accent']])
    await sharp(Buffer.from(svg)).webp({ quality: 80, alphaQuality: 85 }).toFile(path.join(ART, `${name}.webp`))
}

;(async () => {
  await emptyMoments()
  for (const job of LINE_ART) await lineArt(job)
  for (const [src, dir, name, w, h, q] of PICTURES) {
    let s = sharp(path.join(SRC, src))
    s = h ? s.resize(w, h, { fit: 'cover', position: 'attention' }) : s.resize({ width: w, withoutEnlargement: true })
    await s.webp({ quality: q }).toFile(path.join(dir, `${name}.webp`))
  }
  for (const d of [ART, SITE]) for (const f of fs.readdirSync(d)) console.log(path.relative(ROOT, path.join(d, f)), (fs.statSync(path.join(d, f)).size / 1024).toFixed(1), 'KB')
})()
