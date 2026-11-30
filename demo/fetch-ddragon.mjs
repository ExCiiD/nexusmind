/**
 * Site demo (docs/contracts/site-demo.md § 4, user's choice 30/11 « héberger les images »): the champion icons the
 * demo shows are hosted under /demo/, so a visitor's browser never contacts Riot's CDN (no IP sent to a third party,
 * Cyber's GDPR condition).
 *
 *   COLLECT=1 node demo/shots.mjs     writes demo/ddragon-assets.json (the images the demo's screens ask for)
 *   node demo/fetch-ddragon.mjs       downloads them into demo/public/ddragon/<path after /cdn/>
 *
 * Only PNG/JPEG/WebP files from https://ddragon.leagueoflegends.com/cdn/ are accepted, and each answer must start
 * with the PNG/JPEG/WebP signature. Riot assets, used under Riot Games' fan-content terms (legal notice on the site).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const list = JSON.parse(await readFile(path.join(here, 'ddragon-assets.json'), 'utf8'))
const PREFIX = 'https://ddragon.leagueoflegends.com/cdn/'
const SIGNATURES = [[0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff], [0x52, 0x49, 0x46, 0x46]]

let total = 0
for (const url of list) {
  const rel = url.startsWith(PREFIX) ? url.slice(PREFIX.length) : null
  if (!rel || !/^[\w./-]+\.(png|jpe?g|webp)$/i.test(rel) || rel.includes('..')) throw new Error(`Refused: ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} on ${url}`)
  const body = Buffer.from(await res.arrayBuffer())
  if (!SIGNATURES.some((s) => s.every((b, i) => body[i] === b))) throw new Error(`Not an image: ${url}`)
  const file = path.join(here, 'public', 'ddragon', ...rel.split('/'))
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, body)
  total += body.length
}
console.log(`${list.length} images in demo/public/ddragon (${(total / 1024).toFixed(0)} KB)`)
