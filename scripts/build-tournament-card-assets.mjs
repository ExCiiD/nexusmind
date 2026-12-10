#!/usr/bin/env node
/**
 * Tournament cards (07/12/2026): converts the sorted Midjourney pieces (PNG originals, gitignored: assets/carte-mvp,
 * assets/carte-participant, assets/carte-staff) to the WebP the app ships (src/assets/cards-tournament/...).
 * Sizes are twice the largest card the app draws (the zoom view, 360 px wide), so the pieces stay sharp on a HiDPI screen.
 * Re-runnable: overwrites. Usage: node scripts/build-tournament-card-assets.mjs
 */
import { mkdirSync, existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = (p) => join(repo, 'assets', p)
const out = (p) => join(repo, 'src/assets/cards-tournament', p)

const CARD = { width: 720, height: 1260 }
const ART = { width: 480, height: 840 }
const JOBS = []
const add = (from, to, size, quality = 80, trim = false) => JOBS.push({ from: src(from), to: out(to), size, quality, trim })
// A frame or a back: its black margin is cut first (07/12 audit: the corner pieces sat outside the drawn frame), then
// it is stretched to the card (the trimmed pieces are within 2 % of 4:7).
const frame = (from, to) => add(from, to, CARD, 80, true)

for (const l of 'ABCDEFGH') {
  frame(`carte-mvp/cadre/${l}.png`, `mvp/cadre-${l}.webp`)
  add(`carte-mvp/lisere/${l}.png`, `mvp/lisere-${l}.webp`, CARD, 82)
  add(`carte-mvp/sceau/${l}.png`, `mvp/sceau-${l}.webp`, { width: 256, height: 256 }, 84)
  add(`carte-mvp/fond/${l}.png`, `mvp/fond-${l}.webp`, ART, 78)
}
for (const l of 'ABCD') {
  add(`carte-mvp/coin/${l}.png`, `mvp/coin-${l}.webp`, { width: 192, height: 192 }, 84)
  add(`carte-mvp/cimier/${l}.png`, `mvp/cimier-${l}.webp`, { width: 512, height: 128 }, 84)
}
add('carte-mvp/foil.png', 'mvp/foil-A.webp', { width: 512, height: 512 }, 76)
add('carte-mvp/foil-B.png', 'mvp/foil-B.webp', { width: 512, height: 512 }, 76)
add('carte-mvp/foil-C.png', 'mvp/foil-C.webp', { width: 512, height: 512 }, 76)
add('carte-mvp/braises.png', 'mvp/braises.webp', ART, 76)
frame('carte-mvp/verso.png', 'mvp/verso.webp')

for (const n of [1, 2, 3]) frame(`carte-participant/cadre-${n}.png`, `participant/cadre-${n}.webp`)
add('carte-participant/fond.png', 'participant/fond.webp', ART, 78)
frame('carte-participant/verso.png', 'participant/verso.webp')

frame('carte-staff/commune/cadre.png', 'staff/commune-cadre.webp')
frame('carte-staff/rare/cadre.png', 'staff/rare-cadre.webp')
add('carte-staff/rare/lisere.png', 'staff/rare-lisere.webp', CARD, 82)
frame('carte-staff/epique/cadre.png', 'staff/epique-cadre.webp')
add('carte-staff/epique/sceau.png', 'staff/epique-sceau.webp', { width: 256, height: 256 }, 84)
frame('carte-staff/mythique/cadre.png', 'staff/mythique-cadre.webp')
add('carte-staff/mythique/aurore.png', 'staff/mythique-aurore.webp', ART, 78)
add('carte-staff/mythique/halo.png', 'staff/mythique-halo.webp', { width: 512, height: 512 }, 80)
for (const r of ['coach', 'assistant-coach', 'analyste', 'manager', 'owner']) add(`carte-staff/embleme-${r}.png`, `staff/embleme-${r}.webp`, ART, 82)

let bytes = 0
for (const j of JOBS) {
  if (!existsSync(j.from)) { console.error(`missing ${j.from}`); process.exitCode = 1; continue }
  mkdirSync(dirname(j.to), { recursive: true })
  await (j.trim ? sharp(await sharp(j.from).trim({ threshold: 24 }).toBuffer()) : sharp(j.from)).resize(j.size.width, j.size.height, { fit: j.trim ? 'fill' : 'cover' }).webp({ quality: j.quality, effort: 6 }).toFile(j.to)
  bytes += statSync(j.to).size
}
console.log(`${JOBS.length} pieces, ${(bytes / 1024 / 1024).toFixed(2)} MB`)
