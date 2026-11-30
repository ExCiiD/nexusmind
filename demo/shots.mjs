/**
 * Site demo proof (docs/contracts/site-demo.md § 7): walks the demo's screens on the `site-demo` preview
 * (node demo/serve.mjs 5204), saves a capture of each, and reports every request that leaves the origin and every
 * page error. Exit code 1 when a request leaves the origin (Riot's CDN included: the icons are hosted, § 4).
 *
 *   node demo/shots.mjs [outDir] [port]
 */
import { chromium } from 'playwright'
import path from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const out = process.argv[2] ?? 'docs/audits/ui-batch-29-11/site-demo'
const port = process.argv[3] ?? '5204'
const origin = `http://localhost:${port}`
const SHOTS = [
  ['fr', '', '01-tableau-de-bord'],
  ['fr', 'session', '02-session'],
  ['fr', 'review', '03-revue'],
  ['fr', 'record', '04-enregistrements'],
  ['fr', 'record/rec-kaisa', '05-lecteur'],
  ['fr', 'stats/mistakes', '06-labo'],
  ['fr', 'stats', '07-statistiques'],
  ['fr', 'plan', '08-mon-plan'],
  ['fr', 'history', '09-historique'],
  ['fr', 'team-space', '10-lobby'],
  ['fr', 'management', '11-management'],
  ['fr', 'coaching', '12-coaching'],
  ['fr', 'management?tab=trials', '15-essais'],
  ['fr', 'team', '16-equipe'],
  ['fr', 'team-sessions', '17-sessions-equipe'],
  ['en', '', '13-en-dashboard'],
  ['en', 'stats/mistakes', '14-en-lab'],
]
// COLLECT=1 (demo/fetch-ddragon.mjs): more screens, and the Data Dragon images they ask for are written to
// demo/ddragon-assets.json, the list of images the demo hosts itself.
const COLLECT = process.env.COLLECT === '1'
if (COLLECT) {
  for (const r of ['profile', 'settings', 'help', 'stats?tab=progress', 'stats?tab=champions', 'history?tab=sessions', 'team?tab=pool', 'team?tab=draft', 'team?tab=scouting', 'coaching?tab=players', 'team-sessions', 'assessment']) SHOTS.push(['fr', r, `collect-${r.replace(/\W+/g, '-')}`])
}

await mkdir(out, { recursive: true })
const b = await chromium.launch({ channel: 'msedge' })
// Every request off this origin is a failure, Riot's CDN included: the champion icons are hosted under /demo/ddragon/.
const offOrigin = new Set()
/** Data Dragon images a screen asked for that are not hosted yet (window.__ddragonMissing, demo/netLock.ts). */
const missing = new Set()
const report = []
for (const [lang, route, name] of SHOTS) {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)) })
  p.on('request', (r) => { const u = r.url(); if (u.startsWith(origin) || u.startsWith('data:') || u.startsWith('blob:')) return; offOrigin.add(u) })
  await p.goto(`${origin}/demo/?lang=${lang}#/${route}`)
  await p.waitForTimeout(Number(process.env.WAIT ?? 3500))
  if (!name.startsWith('collect-')) await p.screenshot({ path: path.join(out, `${name}.png`) })
  for (const u of await p.evaluate(() => [...(window.__ddragonMissing ?? [])])) missing.add(u)
  report.push({ name, hash: await p.evaluate(() => location.hash), errors: errors.slice(0, 3) })
  await p.close()
}
await b.close()
for (const r of report) console.log(JSON.stringify(r))
const listFile = new URL('./ddragon-assets.json', import.meta.url)
if (COLLECT && missing.size) {
  const hosted = JSON.parse(await readFile(listFile, 'utf8'))
  await writeFile(listFile, JSON.stringify([...new Set([...hosted, ...missing])].sort(), null, 2) + '\n')
  console.log(`${missing.size} new Data Dragon images added to demo/ddragon-assets.json: run node demo/fetch-ddragon.mjs, then npm run demo:build`)
} else console.log(`Data Dragon icons asked for but not hosted (shown without image): ${missing.size}`)
console.log(offOrigin.size ? `OFF-ORIGIN REQUESTS:\n  ${[...offOrigin].join('\n  ')}` : 'No request left the origin.')
process.exit(offOrigin.size ? 1 : 0)
